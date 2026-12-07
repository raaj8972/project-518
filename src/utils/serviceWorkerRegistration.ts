// Service Worker Registration Utility

// Global error handler for dynamic import failures (Chunk Failure Recovery)
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const msg = event.message || '';
    const isChunkError = 
      msg.includes('Failed to fetch dynamically imported module') || 
      msg.includes('Importing a module script failed') ||
      msg.toLowerCase().includes('network');

    if (isChunkError) {
      console.error('[SW Recovery] Critical asset failure detected, clearing cache...');
      
      // Attempt cache recovery
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHE' });
        
        // Listen once for confirmation
        const handleMessage = (msgEvent: MessageEvent) => {
          if (msgEvent.data && msgEvent.data.type === 'CACHE_CLEARED') {
            console.log('[SW Recovery] Cache cleared, forcing clean reload...');
            window.location.reload();
            navigator.serviceWorker.removeEventListener('message', handleMessage);
          }
        };
        navigator.serviceWorker.addEventListener('message', handleMessage);
        
        // Fallback reload if SW doesn't respond
        setTimeout(() => window.location.reload(), 1500);
      } else {
        window.location.reload();
      }
      
      event.preventDefault();
    }
  });
}

const SW_UPDATE_INTERVAL_MS = 5 * 60 * 1000;
const SW_WAKE_DELAY_MS = 5 * 1000;
let swUpdateIntervalId: ReturnType<typeof setInterval> | null = null;
let swWakeTimeoutId: ReturnType<typeof setTimeout> | null = null;

function canFetchServiceWorker(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return false;
  }
  return true;
}

export async function safeUpdateServiceWorker(
  registration: Pick<ServiceWorkerRegistration, 'update'>
): Promise<boolean> {
  if (!canFetchServiceWorker()) {
    return false;
  }

  try {
    await registration.update();
    return true;
  } catch (error) {
    console.debug('[SW] Skipping transient Service Worker update failure:', error);
    return false;
  }
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    const startRegistration = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        window.addEventListener('online', startRegistration, { once: true });
        return;
      }

      navigator.serviceWorker
        .register('/service-worker.js', { updateViaCache: 'none' })
        .then((registration) => {
          console.log('[SW] Service Worker registered:', registration.scope);

          if (swUpdateIntervalId !== null) {
            clearInterval(swUpdateIntervalId);
          }
          if (swWakeTimeoutId !== null) {
            clearTimeout(swWakeTimeoutId);
            swWakeTimeoutId = null;
          }

          let lastCheckAt = Date.now();
          swUpdateIntervalId = setInterval(() => {
            const now = Date.now();
            const elapsed = now - lastCheckAt;
            lastCheckAt = now;

            // Delay briefly after OS sleep/wake so Wi-Fi/DNS can reconnect before fetching /service-worker.js
            if (elapsed > SW_UPDATE_INTERVAL_MS + 30_000) {
              if (swWakeTimeoutId !== null) {
                clearTimeout(swWakeTimeoutId);
              }
              swWakeTimeoutId = setTimeout(() => {
                swWakeTimeoutId = null;
                void safeUpdateServiceWorker(registration);
              }, SW_WAKE_DELAY_MS);
              return;
            }

            void safeUpdateServiceWorker(registration);
          }, SW_UPDATE_INTERVAL_MS);

          // Handle updates
          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (newWorker) {
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  // New service worker available, prompt user to refresh
                  if (confirm('New version available! Refresh to update?')) {
                    newWorker.postMessage({ type: 'SKIP_WAITING' });
                    window.location.reload();
                  }
                }
              });
            }
          });
        })
        .catch((error) => {
          const message = error instanceof Error ? error.message : String(error ?? '');
          if (message.includes('MIME type')) {
            console.error('[SW] Service Worker registration failed:', error);
            console.error('[SW] MIME type mismatch. Ensure server sends application/javascript for /service-worker.js');
          } else {
            console.warn('[SW] Service Worker registration skipped after transient error:', error);
          }
        });

      // Handle controller change (new SW activated)
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        window.location.reload();
      });
    };

    if (document.readyState === 'complete') {
      startRegistration();
    } else {
      window.addEventListener('load', startRegistration, { once: true });
    }
  }
}

export function unregisterServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((registration) => {
        registration.unregister();
      })
      .catch((error) => {
        console.error('[SW] Service Worker unregistration failed:', error);
      });
  }
}
