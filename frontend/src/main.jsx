import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initAuth } from './auth.js';
import { initAnalytics, track } from './analytics.js';
import './styles.css';

initAnalytics();
initAuth().then(({ account, justSignedIn }) => {
  if (justSignedIn) track('login', { method: 'Microsoft Entra ID' });
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App account={account} />
    </StrictMode>,
  );
});
