import { PublicClientApplication, InteractionRequiredAuthError } from '@azure/msal-browser';
import { config } from './config.js';

// Microsoft Entra ID sign-in (authorization code flow + PKCE, handled by MSAL)
export const msal = new PublicClientApplication({
  auth: {
    clientId: config.clientId,
    authority: `https://login.microsoftonline.com/${config.tenantId}`,
    redirectUri: `${window.location.origin}/`,
  },
  cache: { cacheLocation: 'sessionStorage' },
});

const request = { scopes: [config.apiScope] };

export async function initAuth() {
  await msal.initialize();
  const result = await msal.handleRedirectPromise();
  const account = result?.account ?? msal.getAllAccounts()[0] ?? null;
  if (account) msal.setActiveAccount(account);
  return { account, justSignedIn: Boolean(result) };
}

export const signIn = () => msal.loginRedirect(request);
export const signOut = () => msal.logoutRedirect();

/** Access token for our API (audience = API app, scope access_as_user). */
export async function getToken() {
  try {
    const { accessToken } = await msal.acquireTokenSilent(request);
    return accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) await msal.acquireTokenRedirect(request);
    throw err;
  }
}
