output "resource_group" {
  value = azurerm_resource_group.main.name
}

output "function_app_name" {
  value = azurerm_function_app_flex_consumption.api.name
}

output "api_base_url" {
  value = "https://${azurerm_function_app_flex_consumption.api.default_hostname}/api"
}

output "web_storage_account" {
  value = azurerm_storage_account.web.name
}

output "web_url" {
  value = local.web_origin
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}
