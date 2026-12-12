import { PublicClientApplication, InteractionRequiredAuthError } from '@azure/msal-browser';
import { config } from './config.js';

// Microsoft Entra ID sign-in (authorization code flow + PKCE, handled by MSAL).
// Created on first use so the demo preview can run without an Entra app.
let client;
export function msal() {
  client ??= new PublicClientApplication({
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId}`,
      redirectUri: `${window.location.origin}/`,
    },
    cache: { cacheLocation: 'sessionStorage' },
  });
  return client;
}

const request = { scopes: [config.apiScope] };

export async function initAuth() {
  await msal().initialize();
  const result = await msal().handleRedirectPromise();
  const account = result?.account ?? msal().getAllAccounts()[0] ?? null;
  if (account) msal().setActiveAccount(account);
  return { account, justSignedIn: Boolean(result) };
}

// In the demo preview (VITE_DEMO=1) there is no Entra app: "signing in" just opens the demo library.
const demo = import.meta.env.VITE_DEMO === '1';
export const signIn = () => (demo ? location.assign('/') : msal().loginRedirect(request));
export const signOut = () => (demo ? location.assign('/?signedout') : msal().logoutRedirect());

/** Access token for our API (audience = API app, scope access_as_user). */
export async function getToken() {
  try {
    const { accessToken } = await msal().acquireTokenSilent(request);
    return accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) await msal().acquireTokenRedirect(request);
    throw err;
  }
}
