# -----------------------------------------------------------------------------
# AZURE STACK (germanywestcentral): Storage static website (front end),
# Function App (API, Flex Consumption), Cosmos DB (free tier, keyless RBAC),
# Key Vault (secrets), Application Insights and a budget alert.
# The Entra ID app registrations come from infra/bootstrap (see README).
# Reads the AWS stack outputs (bucket, presigner key, webhook secret) from the
# AWS remote state and stores the secret ones in Key Vault.
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.30" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
  }
  # resource_group_name / storage_account_name / container_name / key are
  # passed with -backend-config (see workflows). Auth: OIDC + Entra ID.
  backend "azurerm" {}
}

provider "azurerm" {
  features {
    key_vault {
      purge_soft_delete_on_destroy = true
    }
  }
}

data "azurerm_client_config" "current" {}
data "azurerm_subscription" "current" {}

data "terraform_remote_state" "aws" {
  backend = "s3"
  config = {
    bucket = var.aws_state_bucket
    key    = "aws/terraform.tfstate"
    region = var.aws_region
  }
}

locals {
  name              = "${var.project}-${var.suffix}"
  function_app_name = "func-${var.project}-${var.suffix}" # must match infra/aws locals
  aws               = data.terraform_remote_state.aws.outputs
  tags              = { project = var.project, managed_by = "terraform", stack = "azure" }
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${local.name}"
  location = var.location
  tags     = local.tags
}

# ============================ Observability ==================================

resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-${local.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "PerGB2018"
  retention_in_days   = 30
  daily_quota_gb      = 0.5 # hard cap, keeps it inside the free 5 GB/month
  tags                = local.tags
}

resource "azurerm_application_insights" "main" {
  name                = "appi-${local.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  workspace_id        = azurerm_log_analytics_workspace.main.id
  application_type    = "web"
  tags                = local.tags
}

# ======================== Cosmos DB (free tier) ==============================

resource "azurerm_cosmosdb_account" "main" {
  name                         = "cosmos-${local.name}"
  resource_group_name          = azurerm_resource_group.main.name
  location                     = azurerm_resource_group.main.location
  offer_type                   = "Standard"
  kind                         = "GlobalDocumentDB"
  free_tier_enabled            = true  # 1000 RU/s + 25 GB free (one per subscription)
  local_authentication_enabled = false # no keys at all: Entra ID RBAC only

  capacity {
    total_throughput_limit = 1000 # never exceed the free allowance
  }

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.main.location
    failover_priority = 0
  }
  tags = local.tags
}

resource "azurerm_cosmosdb_sql_database" "main" {
  name                = "booktracker"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  throughput          = 1000 # shared by the containers below
}

resource "azurerm_cosmosdb_sql_container" "books" {
  name                  = "books"
  resource_group_name   = azurerm_resource_group.main.name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths   = ["/userId"]
  partition_key_version = 2
}

resource "azurerm_cosmosdb_sql_container" "quotes" {
  name                  = "quotes"
  resource_group_name   = azurerm_resource_group.main.name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths   = ["/userId"]
  partition_key_version = 2
}

# ============================== Key Vault ====================================

resource "azurerm_key_vault" "main" {
  name                       = "kv-${local.name}"
  resource_group_name        = azurerm_resource_group.main.name
  location                   = azurerm_resource_group.main.location
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
  purge_protection_enabled   = false
  tags                       = local.tags
}

# The identity running Terraform (GitHub Actions) may write secrets
resource "azurerm_role_assignment" "deployer_kv" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

# RBAC propagation can take a minute
resource "time_sleep" "kv_rbac" {
  depends_on      = [azurerm_role_assignment.deployer_kv]
  create_duration = "60s"
}

resource "azurerm_key_vault_secret" "aws_access_key_id" {
  name         = "aws-access-key-id"
  value        = local.aws.presigner_access_key_id
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.kv_rbac]
}

resource "azurerm_key_vault_secret" "aws_secret_access_key" {
  name         = "aws-secret-access-key"
  value        = local.aws.presigner_secret_access_key
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.kv_rbac]
}

resource "azurerm_key_vault_secret" "webhook_secret" {
  name         = "webhook-secret"
  value        = local.aws.webhook_secret
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.kv_rbac]
}

# ======================= Function App (backend API) ==========================

resource "azurerm_storage_account" "func" {
  name                            = "st${var.project}fn${var.suffix}"
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  tags                            = local.tags
}

resource "azurerm_storage_container" "func_deploy" {
  name                  = "deployments"
  storage_account_id    = azurerm_storage_account.func.id
  container_access_type = "private"
}

resource "azurerm_service_plan" "func" {
  name                = "asp-${local.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  os_type             = "Linux"
  sku_name            = "FC1" # Flex Consumption: scales to zero, monthly free grant
  tags                = local.tags
}

locals {
  kv_ref = "@Microsoft.KeyVault(VaultName=${azurerm_key_vault.main.name};SecretName=%s)"
}

resource "azurerm_function_app_flex_consumption" "api" {
  name                = local.function_app_name
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  service_plan_id     = azurerm_service_plan.func.id

  storage_container_type      = "blobContainer"
  storage_container_endpoint  = "${azurerm_storage_account.func.primary_blob_endpoint}${azurerm_storage_container.func_deploy.name}"
  storage_authentication_type = "SystemAssignedIdentity"

  runtime_name           = "node"
  runtime_version        = "22"
  maximum_instance_count = 40
  instance_memory_in_mb  = 512

  identity {
    type = "SystemAssigned"
  }

  site_config {
    cors {
      allowed_origins = [
        local.web_origin,
        "http://localhost:5173",
      ]
    }
  }

  app_settings = {
    APPLICATIONINSIGHTS_CONNECTION_STRING = azurerm_application_insights.main.connection_string

    # Entra ID token validation
    ENTRA_TENANT_ID = data.azurerm_client_config.current.tenant_id
    API_CLIENT_ID   = var.api_client_id

    # Cosmos DB (keyless: managed identity)
    COSMOS_ENDPOINT = azurerm_cosmosdb_account.main.endpoint
    COSMOS_DATABASE = azurerm_cosmosdb_sql_database.main.name

    # AWS S3 (other cloud)
    S3_BUCKET = local.aws.bucket_name
    S3_REGION = local.aws.aws_region

    # Secrets: Key Vault references only, resolved at runtime by the managed identity
    AWS_ACCESS_KEY_ID     = format(local.kv_ref, azurerm_key_vault_secret.aws_access_key_id.name)
    AWS_SECRET_ACCESS_KEY = format(local.kv_ref, azurerm_key_vault_secret.aws_secret_access_key.name)
    WEBHOOK_SECRET        = format(local.kv_ref, azurerm_key_vault_secret.webhook_secret.name)
  }

  tags = local.tags
}

# --- Managed identity permissions (no connection strings / keys) -------------

resource "azurerm_role_assignment" "func_kv" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_function_app_flex_consumption.api.identity[0].principal_id
}

resource "azurerm_role_assignment" "func_storage_blob" {
  scope                = azurerm_storage_account.func.id
  role_definition_name = "Storage Blob Data Owner"
  principal_id         = azurerm_function_app_flex_consumption.api.identity[0].principal_id
}

resource "azurerm_role_assignment" "func_storage_queue" {
  scope                = azurerm_storage_account.func.id
  role_definition_name = "Storage Queue Data Contributor"
  principal_id         = azurerm_function_app_flex_consumption.api.identity[0].principal_id
}

resource "azurerm_role_assignment" "func_storage_table" {
  scope                = azurerm_storage_account.func.id
  role_definition_name = "Storage Table Data Contributor"
  principal_id         = azurerm_function_app_flex_consumption.api.identity[0].principal_id
}

# Cosmos DB data-plane role "Built-in Data Contributor"
resource "azurerm_cosmosdb_sql_role_assignment" "func" {
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  role_definition_id  = "${azurerm_cosmosdb_account.main.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"
  principal_id        = azurerm_function_app_flex_consumption.api.identity[0].principal_id
  scope               = azurerm_cosmosdb_account.main.id
}

# ================= Front end: Storage static website =========================
# Static Web Apps Free is not offered in the regions the Azure for Students
# policy allows, so the SPA is served by a Storage account static website.

resource "azurerm_storage_account" "web" {
  name                            = "st${var.project}web${var.suffix}"
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  account_kind                    = "StorageV2"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  allow_nested_items_to_be_public = false # the $web endpoint is still served anonymously
  tags                            = local.tags
}

resource "azurerm_storage_account_static_website" "web" {
  storage_account_id = azurerm_storage_account.web.id
  index_document     = "index.html"
  error_404_document = "index.html" # SPA fallback
}

# The pipeline uploads the built front end with Entra ID auth (no account keys)
resource "azurerm_role_assignment" "deployer_web" {
  scope                = azurerm_storage_account.web.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.current.object_id
}

locals {
  web_origin = trimsuffix(azurerm_storage_account.web.primary_web_endpoint, "/")
}

# ================================ Budget =====================================

resource "azurerm_consumption_budget_subscription" "monthly" {
  count           = var.create_budget ? 1 : 0
  name            = "budget-${local.name}"
  subscription_id = data.azurerm_subscription.current.id
  amount          = 5
  time_grain      = "Monthly"

  time_period {
    start_date = formatdate("YYYY-MM-01'T'00:00:00Z", timestamp())
  }

  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }

  notification {
    enabled        = true
    threshold      = 100
    threshold_type = "Forecasted"
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }

  lifecycle {
    ignore_changes = [time_period]
  }
}
