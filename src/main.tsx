import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { listenForInstallPrompt } from './ui/install';
import './index.css';

// Browser bitten, die Daten nicht bei Speichermangel zu löschen (fragt nicht nach, wo er selbst entscheidet).
void navigator.storage
  ?.persisted?.()
  .then((p) => (p ? true : navigator.storage.persist()))
  .catch(() => undefined);

listenForInstallPrompt();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}
