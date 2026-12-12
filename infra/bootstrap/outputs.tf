# Copy these into GitHub -> Settings -> Secrets and variables -> Actions -> *Variables*
# (none of them is a secret)
output "github_variables" {
  value = {
    AZURE_CLIENT_ID       = azuread_application.github.client_id
    AZURE_TENANT_ID       = data.azurerm_client_config.current.tenant_id
    AZURE_SUBSCRIPTION_ID = var.azure_subscription_id
    AWS_ROLE_ARN          = aws_iam_role.github.arn
    AWS_REGION            = var.aws_region
    TF_STATE_RG           = azurerm_resource_group.tfstate.name
    TF_STATE_SA           = azurerm_storage_account.tfstate.name
    TF_STATE_BUCKET       = aws_s3_bucket.tfstate.bucket
    PROJECT_SUFFIX        = var.suffix
    AZURE_LOCATION        = var.azure_location
    API_CLIENT_ID         = azuread_application.api.client_id
    SPA_CLIENT_ID         = azuread_application.spa.client_id
    API_SCOPE             = "api://${azuread_application.api.client_id}/access_as_user"
  }
}
