import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
  try {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    let lastUpdateCheck = 0;

    // Reload once automatically when a newly deployed service worker takes control
    // so installed online apps immediately launch the updated player.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    const triggerUpdateCheck = (registration?: ServiceWorkerRegistration) => {
      if (!registration || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastUpdateCheck < 15_000) return;
      lastUpdateCheck = now;
      registration.update().catch(() => {
        // Offline or transient network error — keep current cached version
      });
    };

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;

        // Check immediately on app launch when online
        triggerUpdateCheck(registration);

        // Re-check when returning to the app or regaining connectivity
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            triggerUpdateCheck(registration);
          }
        });
        window.addEventListener('online', () => {
          triggerUpdateCheck(registration);
        });
      },
      onRegisterError() {
        // Ignore SW errors so the app always renders cleanly
      },
    });
  } catch {
    // Ignore unsupported registration environments
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
