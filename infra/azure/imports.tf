# One-time adoption of Key Vault secrets created by a cancelled deploy run
# (they exist in Azure but were never written to the state). Safe to delete
# this file after a successful apply.
import {
  to = azurerm_key_vault_secret.aws_access_key_id
  id = "https://kv-booktracker-bda26.vault.azure.net/secrets/aws-access-key-id/17bff2fc9152454abe34e373c850e392"
}

import {
  to = azurerm_key_vault_secret.aws_secret_access_key
  id = "https://kv-booktracker-bda26.vault.azure.net/secrets/aws-secret-access-key/173b26ea45964bccac5df533d148061b"
}

import {
  to = azurerm_key_vault_secret.webhook_secret
  id = "https://kv-booktracker-bda26.vault.azure.net/secrets/webhook-secret/2869cb5ca32a466bafb305c8fecf0ae5"
}
