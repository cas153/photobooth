import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isHeadlessDemo } from './lib/demo-mode';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Kiosk service worker (offline app shell). Production only; the dev server
// serves its own module graph and would fight HMR.
if (import.meta.env.PROD && !isHeadlessDemo() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}