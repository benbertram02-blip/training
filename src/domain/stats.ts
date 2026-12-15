import { addDays, diffDays, weekStartOf, type LocalDate } from '../lib/date';
import { round2 } from '../lib/format';
import { epley1RM } from './load';
import { RACE_DATE, RUN_PLAN, runById, type PlannedRun } from './runPlan';
import type { MuscleGroup, RunLog, Session, SessionExercise } from './types';

/** Auswertungen für „Fortschritt“. Reine Funktionen, alles mit Tests. */

export interface SeriesPoint {
  date: LocalDate;
  sessionId: string;
  /** Höchstes eingetragenes Gewicht eines Arbeitssatzes (bei Dips/Klimmzügen: nur das Zusatzgewicht) */
  maxLoad: number | null;
  /** Bestes geschätztes 1RM (Epley) */
  best1RM: number | null;
  /** Der Satz mit dem höchsten Gewicht (bei Gleichstand der mit mehr Wdh.) */
  topSet: { weightKg: number; reps: number } | null;
  workSets: number;
}

/**
 * Zeigt das geschätzte 1RM Sinn? Nur bei normalem Gewicht. Bei Zusatzgewicht (Dips, Klimmzüge, Pistols)
 * wird nur das Zusatzgewicht verglichen – so verfälscht ein schwankendes Körpergewicht den Fortschritt nicht.
 */
export function shows1RM(ex: Pick<SessionExercise, 'loadType'>): boolean {
  return ex.loadType === 'weight';
}

function pointFor(session: Session, ex: SessionExercise): SeriesPoint | null {
  // Verglichen wird immer das eingetragene Gewicht (bei Zusatzgewicht: nur die Scheiben).
  let maxLoad: number | null = null;
  let best1RM: number | null = null;
  let topSet: SeriesPoint['topSet'] = null;
  let workSets = 0;
  for (const s of ex.sets) {
    if (s.kind !== 'work' || !s.done || s.weightKg === null || s.reps === null) continue;
    workSets += 1;
    const load = s.weightKg;
    if (maxLoad === null || load > maxLoad || (load === maxLoad && topSet && s.reps > topSet.reps)) {
      maxLoad = load;
      topSet = { weightKg: s.weightKg, reps: s.reps };
    }
    if (shows1RM(ex)) {
      const e = epley1RM(load, s.reps);
      if (e !== null && (best1RM === null || e > best1RM)) best1RM = e;
    }
  }
  if (workSets === 0) return null;
  return { date: session.date, sessionId: session.id, maxLoad, best1RM, topSet, workSets };
}

const byTime = (a: Session, b: Session) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1);

/** Verlauf einer Übung über alle abgeschlossenen Trainings, alt → neu. */
export function exerciseSeries(sessions: readonly Session[], exerciseId: string): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  for (const s of [...sessions].filter((x) => x.status === 'done').sort(byTime)) {
    // Dieselbe Übung kann in einem Training zweimal vorkommen (z. B. getauscht): zusammenfassen
    const merged = s.exercises.filter((e) => e.exerciseId === exerciseId && !e.skipped);
    if (merged.length === 0) continue;
    const first = merged[0]!;
    const p = pointFor(s, { ...first, sets: merged.flatMap((e) => e.sets) });
    if (p) out.push(p);
  }
  return out;
}

export type TrendMetric = 'e1rm' | 'load' | 'reps';

export interface Trend {
  metric: TrendMetric;
  delta: number;
  days: number;
}

function metricOf(p: SeriesPoint, metric: TrendMetric): number | null {
  if (metric === 'e1rm') return p.best1RM;
  if (metric === 'load') return p.maxLoad;
  return p.topSet?.reps ?? null;
}

/**
 * Wirst du stärker? Vergleicht den neuesten Wert mit dem Stand vor etwa 4 Wochen
 * (oder dem ältesten, wenn es noch nicht so lange her ist).
 */
export function trendOf(series: readonly SeriesPoint[], useE1RM: boolean): Trend | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1]!;
  const metric: TrendMetric =
    useE1RM && last.best1RM !== null ? 'e1rm' : last.maxLoad !== null && last.maxLoad > 0 ? 'load' : 'reps';
  const cutoff = addDays(last.date, -28);
  let base: SeriesPoint | undefined;
  for (let i = series.length - 2; i >= 0; i--) {
    if (series[i]!.date <= cutoff) {
      base = series[i];
      break;
    }
  }
  base ??= series[0]!;
  const a = metricOf(base, metric);
  const b = metricOf(last, metric);
  if (a === null || b === null) return null;
  const days = diffDays(base.date, last.date);
  // Gleiches Gewicht wie vor 4 Wochen, aber mehr Wiederholungen? Das ist auch Fortschritt.
  if (metric === 'load' && a === b && base.topSet && last.topSet && base.topSet.reps !== last.topSet.reps) {
    return { metric: 'reps', delta: last.topSet.reps - base.topSet.reps, days };
  }
  return { metric, delta: round2(b - a), days };
}

export interface ExerciseOverview {
  exerciseId: string;
  name: string;
  loadType: SessionExercise['loadType'];
  countsBodyweight: boolean;
  perSide: boolean;
  count: number;
  last: SeriesPoint;
  /** Bestwerte über alle Zeit */
  bestLoad: number | null;
  best1RM: number | null;
  recent: SeriesPoint[];
  trend: Trend | null;
}

/** Alle Übungen mit Verlauf, zuletzt trainierte zuerst. Ein Durchlauf über alle Trainings. */
export function exerciseOverview(sessions: readonly Session[], names: ReadonlyMap<string, string>): ExerciseOverview[] {
  const done = [...sessions].filter((s) => s.status === 'done').sort(byTime);
  const meta = new Map<string, SessionExercise>();
  const series = new Map<string, SeriesPoint[]>();
  for (const s of done) {
    const ids = new Set(s.exercises.filter((e) => !e.skipped).map((e) => e.exerciseId));
    for (const id of ids) {
      const merged = s.exercises.filter((e) => e.exerciseId === id && !e.skipped);
      const first = merged[0]!;
      const p = pointFor(s, { ...first, sets: merged.flatMap((e) => e.sets) });
      if (!p) continue;
      meta.set(id, first);
      const list = series.get(id) ?? [];
      list.push(p);
      series.set(id, list);
    }
  }
  const out: ExerciseOverview[] = [];
  for (const [id, list] of series) {
    const m = meta.get(id)!;
    const last = list[list.length - 1]!;
    let bestLoad: number | null = null;
    let best1RM: number | null = null;
    for (const p of list) {
      if (p.maxLoad !== null && (bestLoad === null || p.maxLoad > bestLoad)) bestLoad = p.maxLoad;
      if (p.best1RM !== null && (best1RM === null || p.best1RM > best1RM)) best1RM = p.best1RM;
    }
    out.push({
      exerciseId: id,
      name: names.get(id) ?? m.name,
      loadType: m.loadType,
      countsBodyweight: m.countsBodyweight,
      perSide: m.perSide,
      count: list.length,
      last,
      bestLoad,
      best1RM,
      recent: list.slice(-12),
      trend: trendOf(list, shows1RM(m)),
    });
  }
  return out.sort((a, b) => (a.last.date === b.last.date ? a.name.localeCompare(b.name, 'de') : a.last.date < b.last.date ? 1 : -1));
}

/**
 * Arbeitssätze pro Muskelgruppe in einer Woche.
 * Erste Muskelgruppe einer Übung zählt voll, weitere halb.
 */
export function muscleSetsForWeek(sessions: readonly Session[], weekStart: LocalDate): Map<MuscleGroup, number> {
  const end = addDays(weekStart, 6);
  const out = new Map<MuscleGroup, number>();
  for (const s of sessions) {
    if (s.status !== 'done' || s.date < weekStart || s.date > end) continue;
    for (const ex of s.exercises) {
      if (ex.skipped) continue;
      const n = ex.sets.filter((x) => x.kind === 'work' && x.done).length;
      if (n === 0) continue;
      ex.muscles.forEach((m, i) => out.set(m, (out.get(m) ?? 0) + (i === 0 ? n : n / 2)));
    }
  }
  return out;
}

// ---------- Laufen ----------

export interface RunStats {
  /** Fällige Läufe bis heute (ohne optionale Dienstage) */
  due: number;
  doneOfDue: number;
  /** Erledigte optionale Läufe */
  optionalDone: number;
  totalPlanned: number;
  doneTotal: number;
  /** km aus eigenen Angaben, sonst Plan-km */
  km: number;
  longestKm: number | null;
  next: PlannedRun | null;
  daysToRace: number;
}

export function runStats(logs: readonly RunLog[], today: LocalDate): RunStats {
  const done = new Map(logs.filter((l) => l.done).map((l) => [l.runId, l]));
  let due = 0;
  let doneOfDue = 0;
  let optionalDone = 0;
  let km = 0;
  let longest: number | null = null;
  for (const run of RUN_PLAN) {
    const log = done.get(run.id);
    if (!run.optional && run.date <= today) {
      due += 1;
      if (log) doneOfDue += 1;
    }
    if (log) {
      if (run.optional) optionalDone += 1;
      const k = log.km ?? run.km;
      km += k;
      if (longest === null || k > longest) longest = k;
    }
  }
  // Erledigte Läufe, die es im Plan nicht (mehr) gibt, trotzdem mitzählen
  for (const l of done.values()) {
    if (runById(l.runId)) continue;
    if (l.km !== null) {
      km += l.km;
      if (longest === null || l.km > longest) longest = l.km;
    }
  }
  return {
    due,
    doneOfDue,
    optionalDone,
    totalPlanned: RUN_PLAN.length,
    doneTotal: done.size,
    km: round2(km),
    longestKm: longest,
    next: RUN_PLAN.find((r) => r.date >= today && !done.has(r.id)) ?? null,
    daysToRace: diffDays(today, RACE_DATE),
  };
}

/** Zielpace in Sekunden pro km, z. B. 1:45:00 auf 21,0975 km ≈ 4:59/km. */
export function goalPaceSec(goal: string, km = 21.0975): number {
  const [h, m, s] = goal.split(':').map(Number);
  return ((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0)) / km;
}

/** Wochenstarts der letzten n Wochen bis einschließlich der Woche von today, alt → neu. */
export function lastWeeks(today: LocalDate, n: number): LocalDate[] {
  const current = weekStartOf(today);
  return Array.from({ length: n }, (_, i) => addDays(current, -7 * (n - 1 - i)));
}
