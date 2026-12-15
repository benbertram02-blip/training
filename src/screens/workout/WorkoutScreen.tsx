import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../../db/instance';
import { deleteSession, discardSession, finishEdit, finishSession, lastExerciseLog, mutateSession } from '../../db/repo';
import { suggestNext } from '../../domain/progression';
import {
  addSet,
  adjustTimer,
  clearTimer,
  completeSet,
  countOpenSets,
  defaultMakeId,
  findSet,
  moveExercise,
  removeSet,
  restoreSet,
  setSkipped,
  stepSet,
  swapExercise,
  toggleSetKind,
  uncompleteSet,
  updateSet,
  type RemovedSet,
} from '../../domain/session';
import type { Exercise, Session, SessionExercise, SetEntry } from '../../domain/types';
import { formatDate, formatDuration } from '../../lib/date';
import { formatKg } from '../../lib/format';
import { Button, MenuItem, Sheet } from '../../ui/components';
import { unlockAudio } from '../../ui/feedback';
import { useNow, useTapGuard, useWakeLock } from '../../ui/hooks';
import { IconBack, IconDown, IconNote, IconPlus, IconSkip, IconSwap, IconTrash, IconUp } from '../../ui/icons';
import { back, go, paths } from '../../ui/router';
import { useToast } from '../../ui/toast';
import { ExerciseCard, type SetHandlers } from './ExerciseCard';
import { RestTimerBar } from './RestTimerBar';

type SheetState =
  | { type: 'set'; setId: string }
  | { type: 'exercise'; exKey: string }
  | { type: 'swap'; exKey: string }
  | { type: 'note'; exerciseId: string }
  | { type: 'finish' }
  | { type: 'discard' }
  | { type: 'delete' }
  | { type: 'empty' }
  | null;

/**
 * live: laufendes Training (Timer, Bildschirm bleibt an).
 * edit: abgeschlossenes Training nachträglich ändern oder nachtragen.
 */
export function WorkoutScreen({ id, mode = 'live' }: { id: string; mode?: 'live' | 'edit' }) {
  const editing = mode === 'edit';
  const session = useLiveQuery(async () => (await db.sessions.get(id)) ?? null, [id]);
  const settings = useLiveQuery(() => db.settings.get('app'), []);
  const catalog = useLiveQuery(() => db.exercises.toArray(), []);
  const exIdsKey = session ? session.exercises.map((e) => e.exerciseId).join('|') : '';
  // Beim Bearbeiten zählt nur, was VOR diesem Training war.
  const before = editing && session ? `${session.date}|${session.startedAt}` : '';
  // „Letztes Mal“ einmal laden, nicht bei jedem Tipp: Der Verlauf ändert sich während des Trainings nicht,
  // und mit vielen Trainings wäre das Neuladen bei jedem Abhaken spürbar.
  const [loadedLogs, setLastLogs] = useState<Record<string, SessionExercise | null> | null>(null);
  useEffect(() => {
    if (!exIdsKey) return;
    let alive = true;
    void (async () => {
      const map: Record<string, SessionExercise | null> = {};
      const [date, startedAt] = before ? before.split('|') : [];
      const limit = date && startedAt ? { date, startedAt: Number(startedAt) } : undefined;
      for (const exId of exIdsKey.split('|').filter(Boolean)) {
        map[exId] = (await lastExerciseLog(db, exId, id, limit))?.exercise ?? null;
      }
      if (alive) setLastLogs(map);
    })();
    return () => {
      alive = false;
    };
  }, [exIdsKey, id, before]);
  // Ohne Übungen (oder gelöschtes Training) gibt es nichts zu laden.
  const lastLogs = exIdsKey ? loadedLogs : {};

  const toast = useToast();
  const guard = useTapGuard();
  const [sheet, setSheet] = useState<SheetState>(null);

  useWakeLock(session?.status === 'active');

  const save = useCallback(
    async (fn: (s: Session) => Session) => {
      try {
        return await mutateSession(db, id, fn);
      } catch {
        toast('Speichern hat nicht geklappt. Bitte noch einmal tippen.');
        return null;
      }
    },
    [id, toast],
  );

  // Abgeschlossen? Dann zur Zusammenfassung. Läuft es noch? Dann nicht im Bearbeiten-Modus.
  useEffect(() => {
    if (!session) return;
    if (!editing && session.status === 'done') go(paths.summary(session.id), { replace: true });
    if (editing && session.status === 'active') go(paths.workout(session.id), { replace: true });
  }, [session, editing]);

  // Nach dem Öffnen dorthin scrollen, wo es weitergeht.
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !session) return;
    scrolled.current = true;
    if (session.activeSetId) {
      document.getElementById(`set-${session.activeSetId}`)?.scrollIntoView({ block: 'center' });
    }
  }, [session]);

  // Meldungen über dem Timer anzeigen
  const timerVisible = !!session?.restTimer;
  useEffect(() => {
    document.documentElement.style.setProperty('--toast-bottom', timerVisible ? '112px' : '16px');
    return () => {
      document.documentElement.style.removeProperty('--toast-bottom');
    };
  }, [timerVisible]);

  const catalogById = useMemo(() => new Map((catalog ?? []).map((e) => [e.id, e])), [catalog]);

  const handlers: SetHandlers = useMemo(
    () => ({
      onValue: (setId, patch) => void save((s) => updateSet(s, setId, patch)),
      onStep: (setId, field, delta) => void save((s) => stepSet(s, setId, field, delta)),
      onActivate: (setId) => void save((s) => (s.activeSetId === setId ? s : { ...s, activeSetId: setId })),
      onSetMenu: (setId) => setSheet({ type: 'set', setId }),
      onCheck: (set: SetEntry) => {
        if (guard(set.id)) return;
        unlockAudio();
        if (set.done) {
          void save((s) => uncompleteSet(s, set.id));
          return;
        }
        (document.activeElement as HTMLElement | null)?.blur?.();
        const tappedAt = Date.now(); // Zeitpunkt des Tippens, nicht des Speicherns
        // Beim Bearbeiten gibt es keine Pause.
        void save((s) => (editing ? clearTimer(completeSet(s, set.id, tappedAt)) : completeSet(s, set.id, tappedAt))).then((next) => {
          const f = next ? findSet(next, set.id) : null;
          if (f && !f.set.done) {
            // Wert fehlt: direkt ins leere Feld springen.
            const missing = f.set.weightKg === null ? `w-${set.id}` : `r-${set.id}`;
            document.getElementById(missing)?.focus();
            return;
          }
          if (next?.activeSetId) {
            // Sofort statt weich: eine laufende Scroll-Bewegung würde den nächsten
            // Tipp auf ein anderes Häkchen lenken. Scrollt nur, wenn der Satz
            // sonst hinter Kopfzeile oder Pausenleiste läge (scroll-margin).
            document.getElementById(`set-${next.activeSetId}`)?.scrollIntoView({ block: 'nearest' });
          }
        });
      },
    }),
    [save, guard, editing],
  );

  if (session === undefined || !catalog || !lastLogs) return <div className="h-dvh" />;
  if (session === null) {
    return (
      <div className="pt-safe px-4 pt-10 text-center">
        <p className="text-[17px]">Dieses Training gibt es nicht mehr.</p>
        <Button className="mt-4" onClick={() => go(paths.today)}>
          Zur Übersicht
        </Button>
      </div>
    );
  }

  const allWork = session.exercises.filter((e) => !e.skipped).flatMap((e) => e.sets.filter((s) => s.kind === 'work'));
  const doneWork = allWork.filter((s) => s.done).length;
  const progressionOn = settings?.progression !== false;

  const removeWithUndo = async (setId: string) => {
    let removed = null as RemovedSet | null;
    await save((s) => {
      const r = removeSet(s, setId);
      removed = r.removed;
      return r.session;
    });
    const r = removed;
    if (r) toast('Satz gelöscht', { label: 'Rückgängig', run: () => void save((s) => restoreSet(s, r)) });
  };

  const sheetEx = sheet && 'exKey' in sheet ? session.exercises.find((e) => e.key === sheet.exKey) : undefined;

  /** Bearbeiten beenden: offene Sätze fallen weg. Ohne abgehakten Satz erst fragen. */
  const doneEditing = async () => {
    const doneSets = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (doneSets === 0) {
      setSheet({ type: 'empty' });
      return;
    }
    await finishEdit(db, id);
    back(paths.session(id));
  };
  const sheetSet = sheet?.type === 'set' ? findSet(session, sheet.setId) : null;

  return (
    <div
      className={timerVisible ? 'pb-[calc(env(safe-area-inset-bottom)+120px)]' : 'pb-[calc(env(safe-area-inset-bottom)+24px)]'}
    >
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-md items-center gap-1 px-1.5">
          <button
            type="button"
            onClick={() => (editing ? void doneEditing() : go(paths.today))}
            aria-label={editing ? 'Zurück (Änderungen sind gespeichert)' : 'Zur Übersicht (Training läuft weiter)'}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-surface-2"
          >
            <IconBack />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-[16px] leading-tight font-semibold">{session.name}</div>
            <div className="tnum text-[13px] text-muted">
              {editing ? `Bearbeiten · ${formatDate(session.date)}` : <Elapsed startedAt={session.startedAt} />} · {doneWork}/
              {allWork.length} Sätze
            </div>
          </div>
          <Button
            variant="primary"
            className="!min-h-11 shrink-0 !px-4"
            onClick={() => (editing ? void doneEditing() : setSheet({ type: 'finish' }))}
          >
            Fertig
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-3 px-3 pt-3">
        {session.exercises.map((ex) => {
          const last = lastLogs[ex.exerciseId] ?? null;
          const suggestion = progressionOn && !editing ? suggestNext(last, ex.target) : null;
          return (
            <ExerciseCard
              key={ex.key}
              ex={ex}
              last={last}
              note={catalogById.get(ex.exerciseId)?.note ?? ''}
              swappedFromName={ex.swappedFrom ? (catalogById.get(ex.swappedFrom)?.name ?? null) : null}
              suggestion={suggestion}
              bodyweightKg={session.bodyweightKg}
              activeSetId={session.activeSetId}
              handlers={handlers}
              onMenu={() => setSheet({ type: 'exercise', exKey: ex.key })}
              onApplySuggestion={(kg) =>
                void save((s) => ({
                  ...s,
                  exercises: s.exercises.map((e) =>
                    e.key === ex.key
                      ? { ...e, sets: e.sets.map((x) => (x.kind === 'work' && !x.done ? { ...x, weightKg: kg } : x)) }
                      : e,
                  ),
                }))
              }
              onAddSet={() => void save((s) => addSet(s, ex.key, 'work', defaultMakeId).session)}
            />
          );
        })}

        {editing ? (
          <div className="space-y-2 pt-2 pb-4">
            <p className="px-1 text-[13px] text-muted">
              Änderungen sind sofort gespeichert. Nicht abgehakte Sätze fallen beim Schließen weg.
            </p>
            <Button variant="primary" size="lg" className="w-full" onClick={() => void doneEditing()}>
              Fertig
            </Button>
            <Button variant="danger" className="w-full" onClick={() => setSheet({ type: 'delete' })}>
              Training löschen
            </Button>
          </div>
        ) : (
          <div className="space-y-2 pt-2 pb-4">
            <Button variant="primary" size="lg" className="w-full" onClick={() => setSheet({ type: 'finish' })}>
              Training beenden
            </Button>
            <Button variant="danger" className="w-full" onClick={() => setSheet({ type: 'discard' })}>
              Training verwerfen
            </Button>
          </div>
        )}
      </main>

      {/* Der Timer bleibt immer an seinem Platz: würde er beim Tippen verschwinden und
          wieder auftauchen, landet ein Tipp aufs Häkchen sonst daneben. */}
      {session.restTimer && (
        <RestTimerBar
          timer={session.restTimer}
          onAdjust={(d) => {
            const tappedAt = Date.now();
            void save((s) => adjustTimer(s, d, tappedAt));
          }}
          onSkip={() => void save(clearTimer)}
        />
      )}

      {/* Satz-Menü */}
      <Sheet open={sheet?.type === 'set'} onClose={() => setSheet(null)} title={sheetSet?.set.kind === 'warmup' ? 'Aufwärmsatz' : 'Satz'}>
        {sheetSet && (
          <>
            <MenuItem
              onClick={() => {
                void save((s) => toggleSetKind(s, sheetSet.set.id));
                setSheet(null);
              }}
            >
              {sheetSet.set.kind === 'warmup' ? 'Als Arbeitssatz markieren' : 'Als Aufwärmsatz markieren'}
            </MenuItem>
            <p className="px-3 pb-2 text-[13px] text-muted">Aufwärmsätze zählen nicht für Volumen, Rekorde oder Steigerung.</p>
            <MenuItem
              danger
              icon={<IconTrash />}
              onClick={() => {
                setSheet(null);
                void removeWithUndo(sheetSet.set.id);
              }}
            >
              Satz löschen
            </MenuItem>
          </>
        )}
      </Sheet>

      {/* Übungs-Menü */}
      <Sheet open={sheet?.type === 'exercise'} onClose={() => setSheet(null)} title={sheetEx?.name}>
        {sheetEx && (
          <ExerciseMenu
            ex={sheetEx}
            isFirst={session.exercises[0]?.key === sheetEx.key}
            isLast={session.exercises[session.exercises.length - 1]?.key === sheetEx.key}
            onClose={() => setSheet(null)}
            onNote={() => setSheet({ type: 'note', exerciseId: sheetEx.exerciseId })}
            onSwap={() => setSheet({ type: 'swap', exKey: sheetEx.key })}
            save={save}
          />
        )}
      </Sheet>

      <Sheet open={sheet?.type === 'swap'} onClose={() => setSheet(null)} title="Übung tauschen (nur heute)">
        {sheetEx && (
          <SwapList
            ex={sheetEx}
            catalog={catalog}
            onPick={async (exercise) => {
              setSheet(null);
              const last = await lastExerciseLog(db, exercise.id, id);
              await save((s) => swapExercise(s, sheetEx.key, exercise, last?.exercise ?? null, defaultMakeId));
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheet?.type === 'note'} onClose={() => setSheet(null)} title="Notiz zur Übung">
        {sheet?.type === 'note' && (
          <NoteEditor exercise={catalogById.get(sheet.exerciseId)} onDone={() => setSheet(null)} />
        )}
      </Sheet>

      <Sheet open={sheet?.type === 'finish'} onClose={() => setSheet(null)} title="Training beenden?">
        <FinishContent
          session={session}
          onCancel={() => setSheet(null)}
          onFinish={async () => {
            setSheet(null);
            const done = await finishSession(db, id, Date.now());
            if (done) go(paths.summary(id), { replace: true });
          }}
        />
      </Sheet>

      <Sheet open={sheet?.type === 'discard'} onClose={() => setSheet(null)} title="Training verwerfen?">
        <p className="text-[15px] text-muted">
          Alle Eingaben dieses Trainings werden gelöscht. Das lässt sich nicht rückgängig machen.
        </p>
        <div className="mt-4 space-y-2">
          <Button
            className="w-full !bg-danger !text-white"
            size="lg"
            onClick={async () => {
              setSheet(null);
              await discardSession(db, id);
              go(paths.today, { replace: true });
            }}
          >
            Ja, verwerfen
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setSheet(null)}>
            Abbrechen
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={sheet?.type === 'delete' || sheet?.type === 'empty'}
        onClose={() => setSheet(null)}
        title={sheet?.type === 'empty' ? 'Kein Satz abgehakt' : 'Training löschen?'}
      >
        <p className="text-[15px] text-muted">
          {sheet?.type === 'empty'
            ? 'Ohne abgehakten Satz bleibt von diesem Training nichts übrig. Löschen oder weiter eintragen?'
            : `Das Training „${session.name}“ vom ${formatDate(session.date)} wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.`}
        </p>
        <div className="mt-4 space-y-2">
          <Button
            className="w-full !bg-danger !text-white"
            size="lg"
            onClick={async () => {
              setSheet(null);
              await deleteSession(db, id);
              back(paths.history);
            }}
          >
            Training löschen
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setSheet(null)}>
            {sheet?.type === 'empty' ? 'Weiter eintragen' : 'Abbrechen'}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

/** Eigene kleine Komponente, damit nur die Uhr jede Sekunde neu zeichnet. */
function Elapsed({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <>{formatDuration(Math.max(0, Math.round((now - startedAt) / 1000)))}</>;
}

function ExerciseMenu({
  ex,
  isFirst,
  isLast,
  onClose,
  onNote,
  onSwap,
  save,
}: {
  ex: SessionExercise;
  isFirst: boolean;
  isLast: boolean;
  onClose: () => void;
  onNote: () => void;
  onSwap: () => void;
  save: (fn: (s: Session) => Session) => Promise<Session | null>;
}) {
  const act = (fn: (s: Session) => Session) => {
    void save(fn);
    onClose();
  };
  return (
    <div>
      <MenuItem icon={<IconNote />} onClick={onNote}>
        Notiz (z. B. Sitzposition)
      </MenuItem>
      <MenuItem icon={<IconSwap />} onClick={onSwap}>
        Übung tauschen – nur heute
      </MenuItem>
      <MenuItem icon={<IconPlus />} onClick={() => act((s) => addSet(s, ex.key, 'warmup', defaultMakeId).session)}>
        Aufwärmsatz hinzufügen
      </MenuItem>
      <MenuItem icon={<IconUp />} disabled={isFirst} onClick={() => act((s) => moveExercise(s, ex.key, -1))}>
        Nach oben
      </MenuItem>
      <MenuItem icon={<IconDown />} disabled={isLast} onClick={() => act((s) => moveExercise(s, ex.key, 1))}>
        Nach unten
      </MenuItem>
      <MenuItem icon={<IconSkip />} onClick={() => act((s) => setSkipped(s, ex.key, !ex.skipped))}>
        {ex.skipped ? 'Wieder aufnehmen' : 'Heute auslassen'}
      </MenuItem>
    </div>
  );
}

function SwapList({ ex, catalog, onPick }: { ex: SessionExercise; catalog: Exercise[]; onPick: (e: Exercise) => void }) {
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const original = ex.swappedFrom ? byId.get(ex.swappedFrom) : undefined;
  const alternatives = ex.alternatives.map((a) => byId.get(a)).filter((e): e is Exercise => !!e && e.id !== ex.exerciseId);
  const shown = new Set([ex.exerciseId, ...(original ? [original.id] : []), ...alternatives.map((a) => a.id)]);
  const rest = catalog.filter((e) => !shown.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return (
    <div>
      {original && (
        <>
          <div className="px-3 pt-1 pb-1 text-[13px] font-semibold text-muted">Zurück zur geplanten Übung</div>
          <MenuItem onClick={() => onPick(original)}>{original.name}</MenuItem>
        </>
      )}
      {alternatives.length > 0 && (
        <>
          <div className="px-3 pt-2 pb-1 text-[13px] font-semibold text-muted">Alternativen</div>
          {alternatives.map((a) => (
            <MenuItem key={a.id} onClick={() => onPick(a)}>
              {a.name}
            </MenuItem>
          ))}
        </>
      )}
      <div className="px-3 pt-2 pb-1 text-[13px] font-semibold text-muted">Alle Übungen</div>
      {rest.map((a) => (
        <MenuItem key={a.id} onClick={() => onPick(a)}>
          {a.name}
        </MenuItem>
      ))}
    </div>
  );
}

function NoteEditor({ exercise, onDone }: { exercise: Exercise | undefined; onDone: () => void }) {
  const [text, setText] = useState(exercise?.note ?? '');
  if (!exercise) return null;
  return (
    <div>
      <p className="pb-2 text-[14px] text-muted">{exercise.name} – gilt für alle künftigen Trainings.</p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          void db.exercises.update(exercise.id, { note: e.target.value });
        }}
        rows={4}
        placeholder="z. B. Sitz Stufe 4, Griff eng"
        className="w-full rounded-xl bg-surface-2 p-3 text-[16px] outline-none focus:ring-2 focus:ring-accent"
      />
      <Button variant="primary" className="mt-3 w-full" onClick={onDone}>
        Fertig
      </Button>
    </div>
  );
}

function FinishContent({ session, onCancel, onFinish }: { session: Session; onCancel: () => void; onFinish: () => void }) {
  const open = countOpenSets(session);
  const done = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const vol = session.exercises.reduce(
    (n, e) => n + e.sets.filter((s) => s.done && s.kind === 'work').length,
    0,
  );
  return (
    <div>
      <p className="text-[15px] text-muted">
        {done} Sätze abgehakt, davon {vol} Arbeitssätze.
        {open > 0 && ` ${open} ${open === 1 ? 'Satz ist' : 'Sätze sind'} nicht abgehakt und ${open === 1 ? 'wird' : 'werden'} nicht gespeichert.`}
      </p>
      {session.bodyweightKg !== null && (
        <p className="mt-1 text-[13px] text-muted">Körpergewicht für dieses Training: {formatKg(session.bodyweightKg)} kg</p>
      )}
      <div className="mt-4 space-y-2">
        <Button variant="primary" size="lg" className="w-full" onClick={onFinish} disabled={done === 0}>
          Beenden und speichern
        </Button>
        <Button variant="ghost" className="w-full" onClick={onCancel}>
          Weiter trainieren
        </Button>
      </div>
      {done === 0 && <p className="mt-2 text-center text-[13px] text-muted">Noch kein Satz abgehakt. Zum Abbrechen „Training verwerfen“ nutzen.</p>}
    </div>
  );
}
