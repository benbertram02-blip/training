import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './components';

const HOUR = 60 * 60 * 1000;

/**
 * Neue App-Version: nur ein Hinweis, nie automatisch neu laden.
 * Während eines laufenden Trainings bleibt der Hinweis ganz weg.
 */
export function UpdateBanner({ blocked }: { blocked: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine && !registration.installing) void registration.update().catch(() => undefined);
      };
      window.setInterval(check, HOUR);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });

  if (!needRefresh || blocked) return null;
  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-50 px-3" role="status">
      <div className="mx-auto mt-2 flex max-w-md items-center gap-2 rounded-2xl bg-surface-2 py-1.5 pr-1.5 pl-4 shadow-lg ring-1 ring-line">
        <span className="flex-1 text-[15px] font-medium">Update verfügbar</span>
        <Button variant="ghost" onClick={() => setNeedRefresh(false)}>
          Später
        </Button>
        <Button variant="primary" onClick={() => void updateServiceWorker(true)}>
          Neu laden
        </Button>
      </div>
    </div>
  );
}
