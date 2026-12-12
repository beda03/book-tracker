# -----------------------------------------------------------------------------
# BOOTSTRAP STACK
# Run ONCE, manually, from a laptop (az login + aws configure).
# Creates what the CI/CD pipeline itself needs before it can run:
#   - remote state backends (Azure Storage + S3)
#   - GitHub Actions OIDC trust on both clouds
#   - the Entra ID app registrations used for user sign-in (SPA + API).
#     They live here because creating app registrations from the pipeline
#     needs a Graph permission with tenant-admin consent, which a student in
#     a university tenant cannot grant. Users may create apps themselves.
# Uses LOCAL state on purpose (chicken-and-egg). See README "Manually created".
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.30" }
    azuread = { source = "hashicorp/azuread", version = "~> 3.4" }
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.azure_subscription_id
}

provider "azuread" {}

provider "aws" {
  region = var.aws_region
}

data "azurerm_client_config" "current" {}
data "azurerm_subscription" "current" {}
data "aws_caller_identity" "current" {}

locals {
  repo = "${var.github_owner}/${var.github_repo}"
  # GitHub OIDC "sub" prefix. Repos created with immutable subjects use
  # "repo:<owner>@<id>/<repo>@<id>" instead of "repo:<owner>/<repo>".
  sub_prefix = var.github_sub_prefix != "" ? var.github_sub_prefix : "repo:${local.repo}"
  tags       = { project = var.project, managed_by = "terraform-bootstrap" }
}

# =============================== AZURE =======================================

resource "azurerm_resource_group" "tfstate" {
  name     = "rg-${var.project}-tfstate"
  location = var.azure_location
  tags     = local.tags
}

resource "azurerm_storage_account" "tfstate" {
  name                            = "st${var.project}tf${var.suffix}"
  resource_group_name             = azurerm_resource_group.tfstate.name
  location                        = azurerm_resource_group.tfstate.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false

  blob_properties {
    versioning_enabled = true
  }
  tags = local.tags
}

resource "azurerm_storage_container" "tfstate" {
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.tfstate.id
  container_access_type = "private"
}

# --- GitHub Actions identity on Azure (OIDC, no client secret) ---------------

resource "azuread_application" "github" {
  display_name = "github-actions-${var.project}"
  owners       = [data.azurerm_client_config.current.object_id]
}

resource "azuread_service_principal" "github" {
  client_id = azuread_application.github.client_id
  owners    = [data.azurerm_client_config.current.object_id]
}

# Federated credentials: which GitHub workflow runs may log in
resource "azuread_application_federated_identity_credential" "main" {
  application_id = azuread_application.github.id
  display_name   = "main-branch"
  audiences      = ["api://AzureADTokenExchange"]
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = "${local.sub_prefix}:ref:refs/heads/main"
}

resource "azuread_application_federated_identity_credential" "pr" {
  application_id = azuread_application.github.id
  display_name   = "pull-requests"
  audiences      = ["api://AzureADTokenExchange"]
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = "${local.sub_prefix}:pull_request"
}

resource "azuread_application_federated_identity_credential" "prod" {
  application_id = azuread_application.github.id
  display_name   = "environment-production"
  audiences      = ["api://AzureADTokenExchange"]
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = "${local.sub_prefix}:environment:production"
}

# Azure RBAC for the pipeline
resource "azurerm_role_assignment" "github_contributor" {
  scope                = data.azurerm_subscription.current.id
  role_definition_name = "Contributor"
  principal_id         = azuread_service_principal.github.object_id
}

# Needed so Terraform can grant the Function App access to Cosmos / Key Vault / Storage
resource "azurerm_role_assignment" "github_uaa" {
  scope                = data.azurerm_subscription.current.id
  role_definition_name = "User Access Administrator"
  principal_id         = azuread_service_principal.github.object_id
}

# State is read/written with Entra ID auth (no storage keys in CI)
resource "azurerm_role_assignment" "github_state" {
  scope                = azurerm_storage_account.tfstate.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azuread_service_principal.github.object_id
}

# ===================== Entra ID app registrations (sign-in) ==================

resource "random_uuid" "scope_access_as_user" {}

# --- API (resource) ---
resource "azuread_application" "api" {
  display_name     = "${var.project}-${var.suffix}-api"
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azurerm_client_config.current.object_id]

  api {
    requested_access_token_version = 2

    oauth2_permission_scope {
      id                         = random_uuid.scope_access_as_user.result
      value                      = "access_as_user"
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Access Book Tracker API"
      admin_consent_description  = "Allows the app to call the Book Tracker API as the signed-in user."
      user_consent_display_name  = "Access Book Tracker API"
      user_consent_description   = "Allows the app to manage your books and quotes."
    }
  }

  lifecycle {
    ignore_changes = [identifier_uris] # managed by azuread_application_identifier_uri
  }
}

resource "azuread_application_identifier_uri" "api" {
  application_id = azuread_application.api.id
  identifier_uri = "api://${azuread_application.api.client_id}"
}

resource "azuread_service_principal" "api" {
  client_id = azuread_application.api.client_id
  owners    = [data.azurerm_client_config.current.object_id]
}

# --- SPA (client) ---
resource "azuread_application" "spa" {
  display_name     = "${var.project}-${var.suffix}-spa"
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azurerm_client_config.current.object_id]

  single_page_application {
    redirect_uris = var.spa_redirect_uris
  }

  required_resource_access {
    resource_app_id = azuread_application.api.client_id
    resource_access {
      id   = random_uuid.scope_access_as_user.result
      type = "Scope"
    }
  }
}

resource "azuread_service_principal" "spa" {
  client_id = azuread_application.spa.client_id
  owners    = [data.azurerm_client_config.current.object_id]
}

# Users are not asked to consent to our own API (owner can pre-authorize)
resource "azuread_application_pre_authorized" "spa" {
  application_id       = azuread_application.api.id
  authorized_client_id = azuread_application.spa.client_id
  permission_ids       = [random_uuid.scope_access_as_user.result]
}

# ================================ AWS ========================================

resource "aws_s3_bucket" "tfstate" {
  bucket = "${var.project}-tfstate-${var.suffix}"
  tags   = local.tags
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# --- GitHub Actions identity on AWS (OIDC, no access keys) -------------------

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  tags           = local.tags
}

data "aws_iam_policy_document" "github_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${local.sub_prefix}:*"]
    }
  }
}

resource "aws_iam_role" "github" {
  name                 = "github-actions-${var.project}"
  assume_role_policy   = data.aws_iam_policy_document.github_trust.json
  max_session_duration = 3600
  tags                 = local.tags
}

# NOTE: broad for a student project (it must create IAM roles/users, S3, Lambda,
# SSM, Budgets). Trust is limited to this single repository. Least-privilege
# policy is listed as an improvement in the README.
resource "aws_iam_role_policy_attachment" "github_admin" {
  role       = aws_iam_role.github.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}
