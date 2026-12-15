import { useCallback, useEffect, useRef, useState } from 'react';

/** Aktuelle Zeit, regelmäßig und nach dem Entsperren neu. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [intervalMs]);
  return now;
}

/** Bildschirm anlassen, solange aktiv (falls das Gerät es kann). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) void lock.release();
      } catch {
        // Nicht unterstützt oder abgelehnt: kein Problem.
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock) void lock.release().catch(() => undefined);
    };
  }, [active]);
}

/**
 * Schutz gegen Doppeltippen: gibt true zurück, wenn der Schlüssel in den
 * letzten `ms` Millisekunden schon ausgelöst wurde.
 */
export function useTapGuard(ms = 450) {
  const last = useRef(new Map<string, number>());
  return useCallback(
    (key: string) => {
      const now = performance.now();
      const prev = last.current.get(key);
      last.current.set(key, now);
      return prev !== undefined && now - prev < ms;
    },
    [ms],
  );
}

/** Führt eine asynchrone Aktion aus und sperrt sie, bis sie fertig ist. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run] as const;
}
