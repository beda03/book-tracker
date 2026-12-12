output "resource_group" {
  value = azurerm_resource_group.main.name
}

output "container_app_name" {
  value = azurerm_container_app.api.name
}

output "acr_name" {
  value = azurerm_container_registry.main.name
}

output "acr_login_server" {
  value = azurerm_container_registry.main.login_server
}

output "api_base_url" {
  value = local.api_base_url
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
