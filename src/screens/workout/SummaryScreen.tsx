import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { db } from '../../db/instance';
import { summarize } from '../../domain/session';
import type { SessionExercise } from '../../domain/types';
import { formatDateLong, formatDuration } from '../../lib/date';
import { formatAdded, formatKg, formatNumber, formatOneDecimal } from '../../lib/format';
import { Button, Card, Eyebrow } from '../../ui/components';
import { IconBack, IconCheck, IconTrophy } from '../../ui/icons';
import { back, go, paths } from '../../ui/router';

function setsLine(ex: SessionExercise) {
  return ex.sets
    .filter((s) => s.done && s.weightKg !== null && s.reps !== null)
    .map((s) => {
      const w = ex.loadType === 'added' ? formatAdded(s.weightKg!) : formatKg(s.weightKg!);
      return `${s.kind === 'warmup' ? 'A ' : ''}${w}×${s.reps}`;
    })
    .join(' · ');
}

/**
 * finished: direkt nach dem Training.
 * view: aus Verlauf oder Woche geöffnet.
 */
export function SummaryScreen({ id, mode = 'finished' }: { id: string; mode?: 'finished' | 'view' }) {
  const viewing = mode === 'view';
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(id);
    if (!session) return null;
    const history = session.exerciseIds.length
      ? await db.sessions.where('exerciseIds').anyOf(session.exerciseIds).distinct().toArray()
      : [];
    return { session, summary: summarize(session, history) };
  }, [id]);

  const stillActive = data?.session.status === 'active';
  useEffect(() => {
    if (stillActive) go(paths.workout(id), { replace: true });
  }, [stillActive, id]);

  // Gelöscht (z. B. gerade eben beim Bearbeiten)? Dann zurück, woher man kam.
  const missing = data === null;
  useEffect(() => {
    if (missing && viewing) back(paths.history);
  }, [missing, viewing]);

  if (data === undefined) return <div className="h-dvh" />;
  if (data === null) {
    return (
      <div className="pt-safe px-4 pt-10 text-center">
        <p>Dieses Training gibt es nicht mehr.</p>
        <Button className="mt-4" onClick={() => go(paths.today)}>
          Zur Übersicht
        </Button>
      </div>
    );
  }
  const { session, summary } = data;
  if (stillActive) return null;
  const loggedLater = session.finishedAt !== null && session.finishedAt === session.startedAt;

  return (
    <div className="pt-safe mx-auto max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+110px)]">
      {viewing ? (
        <header className="flex items-center gap-1 pt-3">
          <button
            type="button"
            onClick={() => back(paths.history)}
            aria-label="Zurück"
            className="-ml-2 grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-surface-2"
          >
            <IconBack />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-[22px] leading-tight font-bold">{session.name}</h1>
            <p className="text-[14px] text-muted">{formatDateLong(session.date)}</p>
          </div>
        </header>
      ) : (
        <div className="flex flex-col items-center pt-8 text-center">
          <div className="animate-pop grid h-16 w-16 place-items-center rounded-full bg-accent text-accent-ink">
            <IconCheck size={34} />
          </div>
          <h1 className="mt-3 text-[28px] font-bold tracking-tight">Training gespeichert</h1>
          <p className="text-[15px] text-muted">
            {session.name} · {formatDateLong(session.date)}
          </p>
        </div>
      )}

      <div className={`${viewing ? 'mt-4' : 'mt-6'} grid grid-cols-3 gap-2`}>
        <Stat label={loggedLater ? 'nachgetragen' : 'Dauer'} value={loggedLater ? '–' : formatDuration(summary.durationSec)} />
        <Stat label="Arbeitssätze" value={String(summary.workSets)} />
        <Stat label="Volumen" value={`${formatNumber(summary.volumeKg)} kg`} />
      </div>

      {summary.records.length > 0 && (
        <Card className="mt-3">
          <Eyebrow className="flex items-center gap-1.5 !text-accent-text">
            <IconTrophy size={16} /> Neue Bestwerte
          </Eyebrow>
          <ul className="mt-2 space-y-2">
            {summary.records.map((r) => (
              <li key={r.exerciseId} className="text-[15px]">
                <div className="font-semibold">{r.name}</div>
                <div className="tnum text-muted">
                  {r.kind === 'load'
                    ? r.added
                      ? `Höchstes Zusatzgewicht: ${formatAdded(r.value)} kg (vorher ${formatAdded(r.previous)} kg)`
                      : `Höchstes Gewicht: ${formatKg(r.value)} kg (vorher ${formatKg(r.previous)} kg)`
                    : `Geschätztes 1RM: ${formatOneDecimal(r.value)} kg (vorher ${formatOneDecimal(r.previous)} kg)`}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-3">
        <Eyebrow>Übungen</Eyebrow>
        <ul className="mt-1 divide-y divide-line/60">
          {session.exercises
            .filter((e) => e.sets.some((s) => s.done))
            .map((e) => (
              <li key={e.key} className="py-2">
                <div className="text-[15px] font-medium">{e.name}</div>
                <div className="tnum text-[14px] text-muted">{setsLine(e)}</div>
              </li>
            ))}
        </ul>
      </Card>

      {session.bodyweightKg !== null && (
        <p className="mt-3 px-1 text-[13px] text-muted">
          Körpergewicht an diesem Tag: {formatKg(session.bodyweightKg)} kg (bleibt fest, auch wenn du später ein neues einträgst)
        </p>
      )}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6 pb-3">
        <div className="mx-auto flex max-w-md gap-2">
          <Button size="lg" className={viewing ? 'flex-1' : 'shrink-0'} onClick={() => go(paths.edit(id))}>
            Bearbeiten
          </Button>
          {!viewing && (
            <Button variant="primary" size="lg" className="flex-1" onClick={() => go(paths.today, { replace: true })}>
              Fertig
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface px-2 py-3 text-center">
      <div className="tnum text-[20px] leading-tight font-bold">{value}</div>
      <div className="text-[12px] text-muted">{label}</div>
    </div>
  );
}
