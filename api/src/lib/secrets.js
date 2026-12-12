import { SecretClient } from '@azure/keyvault-secrets';
import { DefaultAzureCredential } from '@azure/identity';

// Key Vault secret name -> environment variable used by the code.
export const SECRET_MAP = {
  'aws-access-key-id': 'AWS_ACCESS_KEY_ID',
  'aws-secret-access-key': 'AWS_SECRET_ACCESS_KEY',
  'webhook-secret': 'WEBHOOK_SECRET',
};

/**
 * Reads the secrets from Azure Key Vault with the container's managed identity
 * and keeps them in memory (process.env of this process only). Nothing secret
 * is stored in the Container App configuration. Skipped when KEY_VAULT_URL is
 * not set (local development with a .env file).
 */
export async function loadSecrets({
  vaultUrl = process.env.KEY_VAULT_URL,
  client = vaultUrl && new SecretClient(vaultUrl, new DefaultAzureCredential()),
  attempts = 6,
  delayMs = 5000,
} = {}) {
  if (!vaultUrl) return false;
  for (let i = 1; ; i++) {
    try {
      const values = await Promise.all(
        Object.keys(SECRET_MAP).map(async (name) => [name, (await client.getSecret(name)).value]),
      );
      for (const [name, value] of values) process.env[SECRET_MAP[name]] = value;
      return true;
    } catch (err) {
      // Role assignments can take a minute to propagate after a deploy
      if (i >= attempts) throw err;
      console.error(`Key Vault read failed (attempt ${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
