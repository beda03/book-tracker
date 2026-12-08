output "resource_group" {
  value = azurerm_resource_group.main.name
}

output "function_app_name" {
  value = azurerm_function_app_flex_consumption.api.name
}

output "api_base_url" {
  value = "https://${azurerm_function_app_flex_consumption.api.default_hostname}/api"
}

output "static_web_app_name" {
  value = azurerm_static_web_app.web.name
}

output "static_web_app_url" {
  value = "https://${azurerm_static_web_app.web.default_host_name}"
}

output "tenant_id" {
  value = data.azurerm_client_config.current.tenant_id
}

output "spa_client_id" {
  value = azuread_application.spa.client_id
}

output "api_scope" {
  value = "api://${azuread_application.api.client_id}/access_as_user"
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}
