import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initAuth } from './auth.js';
import { initAnalytics, track } from './analytics.js';
import { api } from './api.js';
import './styles.css';

const demo = import.meta.env.VITE_DEMO === '1';

initAnalytics();
// VITE_DEMO=1: in-memory backend for local design previews (never in a normal build)
const boot = demo
  ? import('./demo.js').then(({ demoApi, demoAccount }) => {
    Object.assign(api, demoApi);
    return { account: location.search.includes('signedout') ? null : demoAccount, justSignedIn: false };
  })
  : initAuth();

boot.then(({ account, justSignedIn }) => {
  if (justSignedIn) track('login', { method: 'Microsoft Entra ID' });
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App account={account} />
    </StrictMode>,
  );
});
