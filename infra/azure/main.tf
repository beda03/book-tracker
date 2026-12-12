# -----------------------------------------------------------------------------
# AZURE STACK (germanywestcentral): Storage static website (front end),
# Container Apps (API container, image in ACR), Cosmos DB (free tier, keyless
# RBAC), Key Vault (secrets), Log Analytics and a budget alert.
# The Entra ID app registrations come from infra/bootstrap (see README).
# Reads the AWS stack outputs (bucket, presigner key, webhook secret) from the
# AWS remote state and stores the secret ones in Key Vault. Writes the API
# callback URL back to AWS SSM for the Lambda.
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.30" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    azapi   = { source = "Azure/azapi", version = "~> 2.4" }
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

provider "aws" {
  region = var.aws_region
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
  name = "${var.project}-${var.suffix}"
  aws  = data.terraform_remote_state.aws.outputs
  tags = { project = var.project, managed_by = "terraform", stack = "azure" }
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

# ================= Container Apps (backend API) ===============================
# Azure for Students blocks every App Service plan (Functions FC1/Y1, F1...),
# so the API runs as a container on Azure Container Apps (consumption,
# scales to zero, monthly free grant). The event-driven serverless part is the
# AWS Lambda.

# One user-assigned identity for the API: pulls the image, reads Key Vault,
# talks to Cosmos DB. Created before the app so the roles exist when the first
# revision starts.
resource "azurerm_user_assigned_identity" "api" {
  name                = "id-${local.name}-api"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  tags                = local.tags
}

resource "azurerm_container_registry" "main" {
  name                = "acr${var.project}${var.suffix}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "Basic"
  admin_enabled       = false # admin user off; pulls and pushes use Entra ID identities
  tags                = local.tags
}

resource "azurerm_role_assignment" "api_acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
}

# The pipeline pushes images with its OIDC identity
resource "azurerm_role_assignment" "deployer_acr_push" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPush"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "api_kv" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
}

# Cosmos DB data-plane role "Built-in Data Contributor"
resource "azurerm_cosmosdb_sql_role_assignment" "api" {
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  role_definition_id  = "${azurerm_cosmosdb_account.main.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"
  principal_id        = azurerm_user_assigned_identity.api.principal_id
  scope               = azurerm_cosmosdb_account.main.id
}

resource "time_sleep" "api_rbac" {
  depends_on      = [azurerm_role_assignment.api_acr_pull, azurerm_role_assignment.api_kv]
  create_duration = "60s"
}

# Created with azapi so the environment mode can be set explicitly. Without it
# Azure now creates an "Express" environment, which cannot pull private ACR
# images with a managed identity or use Key Vault secret references.
resource "azapi_resource" "cae" {
  type      = "Microsoft.App/managedEnvironments@2026-07-01"
  name      = "cae-${local.name}-wp"
  parent_id = azurerm_resource_group.main.id
  location  = azurerm_resource_group.main.location
  tags      = local.tags

  body = {
    properties = {
      environmentMode = "WorkloadProfiles"
      workloadProfiles = [
        { name = "Consumption", workloadProfileType = "Consumption" } # serverless, scale to zero
      ]
      appLogsConfiguration = {
        destination = "log-analytics"
        logAnalyticsConfiguration = {
          customerId = azurerm_log_analytics_workspace.main.workspace_id
          sharedKey  = azurerm_log_analytics_workspace.main.primary_shared_key
        }
      }
    }
  }
  schema_validation_enabled = false # environmentMode is newer than the bundled schema
}

resource "azurerm_container_app" "api" {
  name                         = "ca-${local.name}-api"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azapi_resource.cae.id
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.api.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.api.id
  }

  ingress {
    external_enabled = true
    target_port      = 8080
    transport        = "auto"
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = 0 # scale to zero
    max_replicas = 2

    container {
      name = "api"
      # Placeholder for the very first apply; the deploy workflow then sets
      # the real image from ACR (ignored below so Terraform does not revert it).
      image  = "mcr.microsoft.com/k8se/quickstart:latest"
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "PORT"
        value = "8080"
      }
      env {
        name  = "ALLOWED_ORIGINS"
        value = join(",", [local.web_origin, "http://localhost:5173"])
      }
      # Entra ID token validation
      env {
        name  = "ENTRA_TENANT_ID"
        value = data.azurerm_client_config.current.tenant_id
      }
      env {
        name  = "API_CLIENT_ID"
        value = var.api_client_id
      }
      # Cosmos DB (keyless: managed identity)
      env {
        name  = "COSMOS_ENDPOINT"
        value = azurerm_cosmosdb_account.main.endpoint
      }
      env {
        name  = "COSMOS_DATABASE"
        value = azurerm_cosmosdb_sql_database.main.name
      }
      env {
        name  = "AZURE_CLIENT_ID" # tells DefaultAzureCredential which identity to use
        value = azurerm_user_assigned_identity.api.client_id
      }
      # AWS S3 (other cloud)
      env {
        name  = "S3_BUCKET"
        value = local.aws.bucket_name
      }
      env {
        name  = "S3_REGION"
        value = local.aws.aws_region
      }
      # Secrets are NOT in the configuration: the API reads them from Key Vault
      # at startup with its managed identity (api/src/lib/secrets.js).
      # (Express environments do not support Key Vault secret references.)
      env {
        name  = "KEY_VAULT_URL"
        value = azurerm_key_vault.main.vault_uri
      }

      liveness_probe {
        transport = "HTTP"
        port      = 8080
        path      = "/healthz"
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }

  depends_on = [
    time_sleep.api_rbac,
    azurerm_cosmosdb_sql_role_assignment.api,
    azurerm_key_vault_secret.aws_access_key_id,
    azurerm_key_vault_secret.aws_secret_access_key,
    azurerm_key_vault_secret.webhook_secret,
  ]
  tags = local.tags
}

locals {
  api_base_url = "https://${azurerm_container_app.api.ingress[0].fqdn}/api"
}

# The Container App URL is only known after it exists, so the AWS Lambda reads
# its callback URL from SSM, written here (AWS creds come from the same OIDC
# login used for the AWS stack).
resource "aws_ssm_parameter" "webhook_url" {
  name  = "/${var.project}/webhook-url"
  type  = "String"
  value = "${local.api_base_url}/internal/quotes/processed"
  tags  = local.tags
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
