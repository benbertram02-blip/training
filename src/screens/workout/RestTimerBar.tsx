import { useEffect, useRef } from 'react';
import type { RestTimer } from '../../domain/types';
import { formatDuration } from '../../lib/date';
import { useNow } from '../../ui/hooks';
import { restDoneSignal } from '../../ui/feedback';

/**
 * Pausentimer. Rechnet immer vom gespeicherten Endzeitpunkt aus – nach dem
 * Entsperren stimmt die Anzeige also sofort wieder.
 */
export function RestTimerBar({
  timer,
  onAdjust,
  onSkip,
}: {
  timer: RestTimer;
  onAdjust: (deltaSec: number) => void;
  onSkip: () => void;
}) {
  const now = useNow(250);
  const remainingMs = timer.endsAt - now;
  const remaining = Math.ceil(remainingMs / 1000);
  const over = remaining <= 0;
  const progress = timer.durationSec > 0 ? Math.min(1, Math.max(0, 1 - remainingMs / (timer.durationSec * 1000))) : 1;

  // Signal genau einmal pro Pause – aber nicht, wenn sie schon lange vorbei war (App war zu).
  const signalled = useRef<number | null>(null);
  useEffect(() => {
    if (!over || signalled.current === timer.endsAt) return;
    signalled.current = timer.endsAt;
    if (now - timer.endsAt < 5000) restDoneSignal();
  }, [over, now, timer.endsAt]);

  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur" role="timer" aria-live="off">
      <div className="h-1 w-full bg-surface-3">
        <div className="h-1 bg-accent transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="mx-auto flex max-w-md items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold tracking-wide text-muted uppercase">{over ? 'Pause vorbei' : 'Pause'}</div>
          <div className={`tnum text-[34px] leading-none font-bold ${over ? 'text-accent-text' : 'text-fg'}`}>
            {over ? 'Los!' : formatDuration(remaining)}
          </div>
        </div>
        {!over && (
          <>
            <button
              type="button"
              onClick={() => onAdjust(-15)}
              className="tnum h-12 min-w-14 rounded-xl bg-surface-2 px-2 text-[16px] font-semibold active:bg-surface-3"
              aria-label="15 Sekunden weniger"
            >
              −15
            </button>
            <button
              type="button"
              onClick={() => onAdjust(15)}
              className="tnum h-12 min-w-14 rounded-xl bg-surface-2 px-2 text-[16px] font-semibold active:bg-surface-3"
              aria-label="15 Sekunden mehr"
            >
              +15
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onSkip}
          className="h-12 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold active:bg-surface-3"
        >
          {over ? 'Schließen' : 'Überspringen'}
        </button>
      </div>
    </div>
  );
}
