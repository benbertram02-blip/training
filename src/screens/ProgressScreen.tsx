import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../db/instance';
import { createPastSession, loadWeek } from '../db/repo';
import { RACE_DATE, RACE_GOAL, RUN_PLAN, runById, runTitle } from '../domain/runPlan';
import { sessionVolume, workSetCount } from '../domain/session';
import {
  exerciseOverview,
  goalPaceSec,
  muscleSetsForWeek,
  runStats,
  type ExerciseOverview,
  type Trend,
} from '../domain/stats';
import { MUSCLE_GROUPS, type RunLog, type Session } from '../domain/types';
import { openSlotFor } from '../domain/week';
import {
  addDays,
  diffDays,
  formatDate,
  formatDateLong,
  formatDateShort,
  formatDuration,
  isoWeek,
  todayLocal,
  WEEKDAY_SHORT,
  weekdayOf,
  weekStartOf,
  type LocalDate,
} from '../lib/date';
import { formatAdded, formatKg, formatNumber, formatOneDecimal, formatPace } from '../lib/format';
import { LineChart, Sparkline } from '../ui/charts';
import { Button, Card, Eyebrow, Sheet } from '../ui/components';
import { useBusy, useNow } from '../ui/hooks';
import { IconArrowRight, IconBack, IconPlus, IconRun } from '../ui/icons';
import { go, paths } from '../ui/router';
import { LogPicker } from './LogPicker';

export function ProgressScreen({ tab }: { tab: 'overview' | 'history' }) {
  return (
    <div className="pt-safe px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <h1 className="pt-5 pb-3 text-[32px] leading-tight font-bold tracking-tight">Fortschritt</h1>
      <div role="tablist" aria-label="Ansicht" className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1">
        {(
          [
            ['overview', 'Übersicht', paths.progress],
            ['history', 'Verlauf', paths.history],
          ] as const
        ).map(([key, label, path]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => go(path, { replace: true })}
            className={`min-h-11 rounded-xl text-[15px] font-semibold ${tab === key ? 'bg-surface-3 text-fg' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'overview' ? <Overview /> : <History />}
    </div>
  );
}

// ---------- Übersicht ----------

function Overview() {
  const now = useNow(60_000);
  const today = todayLocal(now);
  const data = useLiveQuery(async () => {
    const [sessions, exercises, runLogs, bodyweights] = await Promise.all([
      db.sessions.where('status').equals('done').toArray(),
      db.exercises.toArray(),
      db.runLogs.toArray(),
      db.bodyweights.orderBy('date').toArray(),
    ]);
    const names = new Map(exercises.map((e) => [e.id, e.name]));
    return { sessions, overview: exerciseOverview(sessions, names), runLogs, bodyweights };
  }, []);
  if (!data) return <div className="h-dvh" />;
  const { sessions, overview, runLogs, bodyweights } = data;

  return (
    <div className="space-y-3">
      <RaceCard runLogs={runLogs} today={today} />

      <Card>
        <Eyebrow>Wirst du stärker?</Eyebrow>
        {overview.length === 0 ? (
          <p className="mt-2 text-[15px] text-muted">Nach dem ersten Training siehst du hier, wie sich jede Übung entwickelt.</p>
        ) : (
          <ul className="mt-1 -mx-2 divide-y divide-line/60">
            {overview.map((o) => (
              <li key={o.exerciseId}>
                <ExerciseRow o={o} />
              </li>
            ))}
          </ul>
        )}
        {overview.length > 0 && (
          <p className="mt-2 text-[12px] text-muted">
            Vergleich mit dem Stand vor etwa 4 Wochen – geschätztes Maximalgewicht (1RM). Bei Dips und Klimmzügen zählt nur das Zusatzgewicht, dein Körpergewicht spielt keine Rolle.
          </p>
        )}
      </Card>

      <MuscleCard sessions={sessions} today={today} />

      {bodyweights.length > 0 && (
        <Card>
          <Eyebrow>Körpergewicht</Eyebrow>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="tnum text-[24px] font-bold">{formatKg(bodyweights[bodyweights.length - 1]!.kg)} kg</span>
            <span className="text-[13px] text-muted">seit {formatDate(bodyweights[bodyweights.length - 1]!.date)}</span>
          </div>
          {bodyweights.length > 1 && (
            <div className="mt-2">
              <LineChart
                ariaLabel="Körpergewicht im Verlauf"
                height={150}
                series={[{ label: 'Körpergewicht', color: 'var(--run)', points: bodyweights.map((b) => ({ date: b.date, value: b.kg })) }]}
              />
            </div>
          )}
          <button type="button" onClick={() => go(paths.more)} className="mt-1 min-h-11 text-[14px] font-medium text-accent-text">
            Neuen Wert eintragen
          </button>
        </Card>
      )}
    </div>
  );
}

function RaceCard({ runLogs, today }: { runLogs: RunLog[]; today: LocalDate }) {
  const r = runStats(runLogs, today);
  const planStart = weekStartOf(RUN_PLAN[0]!.date);
  const totalDays = diffDays(planStart, RACE_DATE);
  const elapsed = Math.min(totalDays, Math.max(0, diffDays(planStart, today)));
  const testLog = runLogs.find((l) => l.done && runById(l.runId)?.kind === 'test');
  const raceLog = runLogs.find((l) => l.done && runById(l.runId)?.kind === 'race');
  return (
    <Card>
      <Eyebrow className="flex items-center gap-1.5 !text-run">
        <IconRun size={16} /> Halbmarathon
      </Eyebrow>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="tnum text-[34px] leading-none font-bold">
          {r.daysToRace > 0 ? `${r.daysToRace} Tage` : r.daysToRace === 0 ? 'Heute!' : 'Geschafft'}
        </span>
      </div>
      <p className="mt-1 text-[14px] text-muted">
        {formatDateLong(RACE_DATE)} · Ziel {RACE_GOAL} ({formatPace(goalPaceSec(RACE_GOAL))}/km)
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
        <div className="h-full rounded-full bg-run" style={{ width: `${(elapsed / totalDays) * 100}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Läufe erledigt" value={`${r.doneOfDue}/${r.due}`} />
        <Stat label="km gesamt" value={formatOneDecimal(r.km)} />
        <Stat label="längster" value={r.longestKm !== null ? `${formatOneDecimal(r.longestKm)} km` : '–'} />
      </dl>
      {r.optionalDone > 0 && <p className="mt-2 text-[13px] text-muted">Dazu {r.optionalDone} optionale Dienstagsläufe.</p>}
      {testLog?.durationSec != null && (
        <p className="mt-2 text-[14px]">
          10-km-Test: <span className="tnum font-semibold">{formatDuration(testLog.durationSec)}</span>
          {testLog.km ? ` (${formatPace(testLog.durationSec / testLog.km)}/km)` : ''}
        </p>
      )}
      {raceLog?.durationSec != null && (
        <p className="mt-2 text-[14px]">
          Halbmarathon: <span className="tnum font-semibold">{formatDuration(raceLog.durationSec)}</span>
        </p>
      )}
      {r.next && (
        <p className="mt-2 text-[14px] text-muted">
          Nächster Lauf: {WEEKDAY_SHORT[weekdayOf(r.next.date)]} {formatDateShort(r.next.date)} · {runTitle(r.next)}
        </p>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-2">
      <dd className="tnum text-[18px] leading-tight font-bold">{value}</dd>
      <dt className="text-[12px] text-muted">{label}</dt>
    </div>
  );
}

export function lastSetLabel(o: Pick<ExerciseOverview, 'loadType' | 'perSide'>, set: { weightKg: number; reps: number } | null) {
  if (!set) return '–';
  const w = o.loadType === 'added' ? `${formatAdded(set.weightKg)} kg` : `${formatKg(set.weightKg)} kg`;
  return `${w} × ${set.reps}${o.perSide ? ' je Seite' : ''}`;
}

function trendText(t: Trend, lastDate: LocalDate): { text: string; tone: 'up' | 'flat' | 'down' } {
  const since = `seit ${formatDateShort(addDays(lastDate, -t.days))}`;
  if (t.delta === 0) return { text: `gleich ${since}`, tone: 'flat' };
  const sign = t.delta > 0 ? '+' : '−';
  // 1RM ist eine Schätzung: eine Nachkommastelle reicht ("+4,2 kg" statt "+4,17 kg")
  const kg = t.metric === 'e1rm' ? formatOneDecimal(Math.abs(t.delta)) : formatKg(Math.abs(t.delta));
  const amount = t.metric === 'reps' ? `${Math.abs(t.delta)} Wdh.` : `${kg} kg`;
  return { text: `${sign}${amount} ${since}`, tone: t.delta > 0 ? 'up' : 'down' };
}

function ExerciseRow({ o }: { o: ExerciseOverview }) {
  const metric = o.trend?.metric ?? (o.recent.some((p) => p.best1RM !== null) ? 'e1rm' : 'load');
  const values = o.recent
    .map((p) => (metric === 'e1rm' ? p.best1RM : metric === 'load' ? p.maxLoad : (p.topSet?.reps ?? null)))
    .filter((v): v is number => v !== null);
  const t = o.trend ? trendText(o.trend, o.last.date) : null;
  return (
    <button
      type="button"
      onClick={() => go(paths.exercise(o.exerciseId))}
      className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-surface-2"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{o.name}</span>
        <span className="tnum block text-[13px] text-muted">
          {formatDateShort(o.last.date)}: {lastSetLabel(o, o.last.topSet)}
        </span>
        {t && (
          <span
            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[12px] font-semibold ${
              t.tone === 'up' ? 'bg-accent-soft text-accent-text' : t.tone === 'down' ? 'bg-warm-soft text-warm' : 'bg-surface-2 text-muted'
            }`}
          >
            {t.text}
          </span>
        )}
      </span>
      <Sparkline values={values} />
      <IconArrowRight size={18} className="shrink-0 text-muted" />
    </button>
  );
}

function MuscleCard({ sessions, today }: { sessions: Session[]; today: LocalDate }) {
  const [offset, setOffset] = useState(0);
  const week = addDays(weekStartOf(today), -7 * offset);
  const current = muscleSetsForWeek(sessions, week);
  const previous = muscleSetsForWeek(sessions, addDays(week, -7));
  const rows = MUSCLE_GROUPS.filter((m) => (current.get(m) ?? 0) > 0 || (previous.get(m) ?? 0) > 0);
  const max = Math.max(1, ...rows.map((m) => Math.max(current.get(m) ?? 0, previous.get(m) ?? 0)));
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <Eyebrow>Sätze pro Muskel</Eyebrow>
          <div className="tnum text-[14px] text-muted">
            {offset === 0 ? 'Diese Woche' : `KW ${isoWeek(week)}`} · {formatDateShort(week)}–{formatDateShort(addDays(week, 6))}
          </div>
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            aria-label="Woche davor"
            onClick={() => setOffset(offset + 1)}
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2"
          >
            <IconBack size={20} />
          </button>
          <button
            type="button"
            aria-label="Woche danach"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 1))}
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2 disabled:opacity-30"
          >
            <IconArrowRight size={20} />
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">In dieser Woche noch keine Arbeitssätze.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {rows.map((m) => {
            const v = current.get(m) ?? 0;
            const p = previous.get(m) ?? 0;
            return (
              <li key={m}>
                <div className="flex items-baseline justify-between text-[14px]">
                  <span>{m}</span>
                  <span className="tnum">
                    <span className="font-semibold">{formatOneDecimal(v)}</span>
                    <span className="text-muted"> · Vorwoche {formatOneDecimal(p)}</span>
                  </span>
                </div>
                <div className="relative mt-1 h-2 rounded-full bg-surface-3">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${(v / max) * 100}%` }} />
                  <div className="absolute inset-y-[-2px] w-0.5 rounded bg-muted" style={{ left: `calc(${(p / max) * 100}% - 1px)` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[12px] text-muted">
        Erster Muskel einer Übung zählt voll, weitere halb. Strich = Vorwoche. Aufwärmsätze zählen nicht.
      </p>
    </Card>
  );
}

// ---------- Verlauf ----------

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PAGE = 30;

function History() {
  const now = useNow(60_000);
  const today = todayLocal(now);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<LocalDate>(today);
  const [shown, setShown] = useState(PAGE);
  const [logDate, setLogDate] = useState<LocalDate | null>(null);
  const [busy, run] = useBusy();

  const data = useLiveQuery(async () => {
    const [sessions, templates] = await Promise.all([db.sessions.where('status').equals('done').toArray(), db.templates.toArray()]);
    sessions.sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
    templates.sort((a, b) => a.order - b.order);
    return { sessions, templates };
  }, []);
  const runLogs = useLiveQuery(async () => (await db.runLogs.toArray()).filter((l) => l.done), []);

  const byDate = useMemo(() => {
    const m = new Map<string, Session[]>();
    for (const s of data?.sessions ?? []) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [data]);
  const runsByDate = useMemo(() => {
    const m = new Map<string, RunLog[]>();
    for (const l of runLogs ?? []) m.set(l.date, [...(m.get(l.date) ?? []), l]);
    return m;
  }, [runLogs]);

  if (!data || !runLogs) return <div className="h-dvh" />;
  const { sessions, templates } = data;

  const [y, mo] = month.split('-').map(Number) as [number, number];
  const firstOfMonth = `${month}-01`;
  const gridStart = weekStartOf(firstOfMonth);
  const nextMonth = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  const prevMonth = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
  const days: LocalDate[] = [];
  for (let d = gridStart; d < `${nextMonth}-01` || weekdayOf(d) !== 1; d = addDays(d, 1)) days.push(d);

  const daySessions = byDate.get(selected) ?? [];
  const dayRuns = runsByDate.get(selected) ?? [];

  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Voriger Monat"
            onClick={() => setMonth(prevMonth)}
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2"
          >
            <IconBack size={20} />
          </button>
          <h2 className="text-[17px] font-semibold">
            {MONTHS[mo - 1]} {y}
          </h2>
          <button
            type="button"
            aria-label="Nächster Monat"
            onClick={() => setMonth(nextMonth)}
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2"
          >
            <IconArrowRight size={20} />
          </button>
        </div>
        <div className="mt-1 grid grid-cols-7 text-center text-[12px] text-muted" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6, 7].map((w) => (
            <div key={w}>{WEEKDAY_SHORT[w]}</div>
          ))}
        </div>
        <ol className="mt-1 grid grid-cols-7 gap-0.5">
          {days.map((d) => {
            const inMonth = d.startsWith(month);
            const hasStrength = byDate.has(d);
            const hasRun = runsByDate.has(d);
            const isSel = d === selected;
            return (
              <li key={d}>
                <button
                  type="button"
                  onClick={() => setSelected(d)}
                  aria-label={`${formatDateLong(d)}${hasStrength ? ', Krafttraining' : ''}${hasRun ? ', Lauf' : ''}`}
                  aria-pressed={isSel}
                  className={`flex h-12 w-full flex-col items-center justify-center gap-1 rounded-xl ${
                    isSel ? 'bg-surface-3 ring-2 ring-accent' : 'active:bg-surface-2'
                  } ${inMonth ? '' : 'opacity-35'}`}
                >
                  <span className={`tnum text-[14px] ${d === today ? 'font-bold text-accent-text' : ''}`}>{Number(d.slice(8))}</span>
                  <span className="flex h-2 items-center gap-0.5">
                    {hasStrength && <span className="h-2 w-2 rounded-[2px] bg-accent" />}
                    {hasRun && <span className="h-2 w-2 rounded-full bg-run" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card>
        <Eyebrow>{formatDateLong(selected)}</Eyebrow>
        {daySessions.length === 0 && dayRuns.length === 0 && <p className="mt-1 text-[15px] text-muted">Nichts eingetragen.</p>}
        <ul className="mt-1 space-y-1">
          {daySessions.map((s) => (
            <li key={s.id}>
              <SessionRow s={s} showDate={false} />
            </li>
          ))}
          {dayRuns.map((l) => {
            const planned = runById(l.runId);
            return (
              <li key={l.runId} className="flex min-h-12 items-center gap-3 px-2 text-[15px]">
                <span className="h-2.5 w-2.5 rounded-full bg-run" />
                <span className="flex-1">
                  Lauf {planned ? runTitle(planned) : ''}
                  {(l.km !== null || l.durationSec !== null) && (
                    <span className="tnum block text-[13px] text-muted">
                      {l.km !== null ? `${formatOneDecimal(l.km)} km` : ''}
                      {l.km !== null && l.durationSec !== null ? ' · ' : ''}
                      {l.durationSec !== null ? formatDuration(l.durationSec) : ''}
                      {l.km && l.durationSec ? ` · ${formatPace(l.durationSec / l.km)}/km` : ''}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {selected <= today && (
          <Button className="mt-2 w-full" onClick={() => setLogDate(selected)}>
            <IconPlus size={18} /> Training nachtragen
          </Button>
        )}
      </Card>

      <Card className="!px-2">
        <div className="px-2">
          <Eyebrow>Alle Trainings ({sessions.length})</Eyebrow>
        </div>
        {sessions.length === 0 && <p className="mt-1 px-2 text-[15px] text-muted">Noch keine Trainings.</p>}
        <ul className="mt-1 divide-y divide-line/60">
          {sessions.slice(0, shown).map((s) => (
            <li key={s.id}>
              <SessionRow s={s} showDate />
            </li>
          ))}
        </ul>
        {sessions.length > shown && (
          <Button className="mt-2 w-full" onClick={() => setShown(shown + PAGE)}>
            Weitere {Math.min(PAGE, sessions.length - shown)} anzeigen
          </Button>
        )}
      </Card>

      <Sheet open={logDate !== null} onClose={() => setLogDate(null)} title="Welche Einheit?">
        {logDate && (
          <LogPicker
            templates={templates}
            date={logDate}
            busy={busy}
            onPick={(t) =>
              void run(async () => {
                const items = await loadWeek(db, weekStartOf(logDate), today);
                const slot = openSlotFor(items, t.id);
                const id = await createPastSession(db, {
                  templateId: t.id,
                  date: logDate,
                  slotWeek: slot ? weekStartOf(logDate) : null,
                  slotKey: slot?.key ?? null,
                });
                setLogDate(null);
                go(paths.edit(id));
              })
            }
          />
        )}
      </Sheet>
    </div>
  );
}

function SessionRow({ s, showDate }: { s: Session; showDate: boolean }) {
  const loggedLater = s.finishedAt === s.startedAt;
  const minutes = s.finishedAt && !loggedLater ? Math.round((s.finishedAt - s.startedAt) / 60000) : null;
  return (
    <button
      type="button"
      onClick={() => go(paths.session(s.id))}
      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-surface-2"
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-accent" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">
          {showDate && <span className="tnum text-muted">{WEEKDAY_SHORT[weekdayOf(s.date)]} {formatDate(s.date)} · </span>}
          {s.name}
        </span>
        <span className="tnum block text-[13px] text-muted">
          {workSetCount(s)} Arbeitssätze · {formatNumber(sessionVolume(s))} kg
          {minutes !== null ? ` · ${minutes} min` : ' · nachgetragen'}
        </span>
      </span>
      <IconArrowRight size={18} className="shrink-0 text-muted" />
    </button>
  );
}
