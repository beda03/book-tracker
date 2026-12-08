import { config } from './config.js';

// Google Analytics 4 (gtag.js). Loaded only when a Measurement ID is configured.
export function initAnalytics() {
  if (!config.gaId) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${config.gaId}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments); // eslint-disable-line prefer-rest-params
  };
  window.gtag('js', new Date());
  window.gtag('config', config.gaId);
}

/** Custom events: add_book, update_progress, upload_quote, login */
export function track(name, params = {}) {
  if (window.gtag) window.gtag('event', name, params);
}
