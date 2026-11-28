import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Preconnect to Supabase early so DNS + TLS handshake finishes before opening Community Vault
const sbUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
if (sbUrl && typeof document !== 'undefined') {
  try {
    const origin = new URL(sbUrl).origin;
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = origin;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  } catch {
    // ignore malformed URL
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    let refreshing = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
