import { CosmosClient } from '@azure/cosmos';
import { DefaultAzureCredential } from '@azure/identity';

let db;

/** Keyless Cosmos DB client: authenticates with the Container App's managed identity. */
function database() {
  db ??= new CosmosClient({
    endpoint: process.env.COSMOS_ENDPOINT,
    aadCredentials: new DefaultAzureCredential(),
  }).database(process.env.COSMOS_DATABASE);
  return db;
}

export const books = () => database().container('books');
export const quotes = () => database().container('quotes');

/** Reads an item, returning undefined instead of throwing on 404. */
export async function readItem(container, id, partitionKey) {
  try {
    const { resource } = await container.item(id, partitionKey).read();
    return resource;
  } catch (err) {
    if (err.code === 404) return undefined;
    throw err;
  }
}
