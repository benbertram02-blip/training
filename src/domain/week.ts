import {
  addDays,
  dateInWeek,
  diffDays,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  weekdayOf,
  type LocalDate,
  type Weekday,
} from '../lib/date';
import { runsInWeek, runTitle, type PlannedRun } from './runPlan';
import type { RunLog, Session, Template, WeekPlan } from './types';

/**
 * Wochenansicht: Grundplan + Verschiebungen dieser Woche + erledigte Trainings.
 * Reine Funktionen, damit sie gut testbar sind.
 */

export type ItemStatus = 'planned' | 'done' | 'skipped' | 'active';

export interface WeekItem {
  /** "t:<templateId>", "r:<runId>" oder "x:<sessionId>" (Bonus/ungeplant) */
  key: string;
  kind: 'strength' | 'run';
  date: LocalDate;
  originalDate: LocalDate | null;
  moved: boolean;
  status: ItemStatus;
  title: string;
  shortTitle: string;
  templateId: string | null;
  sessionId: string | null;
  run: PlannedRun | null;
  runLog: RunLog | null;
  isBonus: boolean;
  legs: boolean;
  nearBonusHint: boolean;
}

export const templateKey = (templateId: string) => `t:${templateId}`;
export const runKey = (runId: string) => `r:${runId}`;

export function emptyWeekPlan(weekStart: LocalDate): WeekPlan {
  return { weekStart, moves: {}, skipped: [] };
}

/** An welchem Wochentag eine Einheit in dieser Woche dauerhaft liegt. */
export function weekdayForWeek(t: Template, weekStart: LocalDate): Weekday | null {
  if (t.kind !== 'regular') return null;
  let current: Weekday | null = null;
  let currentFrom = '';
  for (const e of t.schedule) {
    if (e.fromWeek <= weekStart && e.fromWeek >= currentFrom) {
      current = e.weekday;
      currentFrom = e.fromWeek;
    }
  }
  return current;
}

export interface ResolveInput {
  weekStart: LocalDate;
  today: LocalDate;
  templates: readonly Template[];
  weekPlan: WeekPlan | null | undefined;
  /** Trainings mit Datum in der Woche oder mit Termin in der Woche */
  sessions: readonly Session[];
  runLogs: readonly RunLog[];
}

export function resolveWeek(input: ResolveInput): WeekItem[] {
  const { weekStart, today, templates } = input;
  const plan = input.weekPlan ?? emptyWeekPlan(weekStart);
  const weekEnd = addDays(weekStart, 6);
  const items: WeekItem[] = [];

  for (const t of templates) {
    const weekday = weekdayForWeek(t, weekStart);
    if (weekday === null) continue;
    const key = templateKey(t.id);
    const originalDate = dateInWeek(weekStart, weekday);
    const plannedDate = plan.moves[key] ?? originalDate;
    const linked = input.sessions.filter((s) => s.slotWeek === weekStart && s.slotKey === key);
    const session = linked.find((s) => s.status === 'done') ?? linked.find((s) => s.status === 'active') ?? null;
    let status: ItemStatus;
    if (session) status = session.status === 'done' ? 'done' : 'active';
    else if (plan.skipped.includes(key) || plannedDate < today) status = 'skipped';
    else status = 'planned';
    const date = session ? session.date : plannedDate;
    items.push({
      key,
      kind: 'strength',
      date,
      originalDate,
      moved: date !== originalDate,
      status,
      title: t.name,
      shortTitle: t.shortName,
      templateId: t.id,
      sessionId: session?.id ?? null,
      run: null,
      runLog: null,
      isBonus: false,
      legs: t.legs,
      nearBonusHint: t.nearBonusHint,
    });
  }

  for (const run of runsInWeek(weekStart)) {
    const key = runKey(run.id);
    const log = input.runLogs.find((l) => l.runId === run.id) ?? null;
    const plannedDate = plan.moves[key] ?? run.date;
    const done = log?.done === true;
    let status: ItemStatus;
    if (done) status = 'done';
    else if (plan.skipped.includes(key) || plannedDate < today) status = 'skipped';
    else status = 'planned';
    const date = done && log ? log.date : plannedDate;
    items.push({
      key,
      kind: 'run',
      date,
      originalDate: run.date,
      moved: date !== run.date,
      status,
      title: `Lauf ${runTitle(run)}`,
      shortTitle: 'Lauf',
      templateId: null,
      sessionId: null,
      run,
      runLog: log,
      isBonus: false,
      legs: false,
      nearBonusHint: false,
    });
  }

  // Bonus und ungeplante Trainings erscheinen an ihrem Tag.
  for (const s of input.sessions) {
    if (s.slotKey !== null || s.date < weekStart || s.date > weekEnd) continue;
    items.push({
      key: `x:${s.id}`,
      kind: 'strength',
      date: s.date,
      originalDate: null,
      moved: false,
      status: s.status === 'done' ? 'done' : 'active',
      title: s.name,
      shortTitle: s.isBonus ? 'Bonus' : s.name,
      templateId: s.templateId,
      sessionId: s.id,
      run: null,
      runLog: null,
      isBonus: s.isBonus,
      legs: false,
      nearBonusHint: false,
    });
  }

  const kindOrder = { strength: 0, run: 1 } as const;
  return items.sort((a, b) => (a.date === b.date ? kindOrder[a.kind] - kindOrder[b.kind] : a.date < b.date ? -1 : 1));
}

export function itemsOn(items: readonly WeekItem[], date: LocalDate): WeekItem[] {
  return items.filter((i) => i.date === date);
}

export function canMove(item: WeekItem): boolean {
  return item.originalDate !== null && item.status !== 'done' && item.status !== 'active';
}

/** Belegt = am Zieltag liegt schon etwas von derselben Art, das noch offen ist. */
export function conflictsAt(items: readonly WeekItem[], key: string, toDate: LocalDate): WeekItem[] {
  const item = items.find((i) => i.key === key);
  if (!item) return [];
  return items.filter((i) => i.key !== key && i.kind === item.kind && i.date === toDate && canMove(i));
}

export type MoveMode = 'move' | 'swap' | 'both';

/**
 * Verschiebt einen Termin innerhalb der Woche.
 * swap: belegte Termine am Zieltag wandern auf den alten Tag.
 * both / move: beide liegen danach am selben Tag.
 */
export function applyMove(
  plan: WeekPlan,
  items: readonly WeekItem[],
  key: string,
  toDate: LocalDate,
  mode: MoveMode,
): WeekPlan {
  const item = items.find((i) => i.key === key);
  if (!item || !canMove(item)) return plan;
  const offset = diffDays(plan.weekStart, toDate);
  if (offset < 0 || offset > 6) throw new Error('Verschieben geht nur innerhalb der Woche.');
  const moves = { ...plan.moves };
  const setDate = (it: WeekItem, d: LocalDate) => {
    if (d === it.originalDate) delete moves[it.key];
    else moves[it.key] = d;
  };
  if (mode === 'swap') {
    for (const c of conflictsAt(items, key, toDate)) setDate(c, item.date);
  }
  setDate(item, toDate);
  return { ...plan, moves, skipped: plan.skipped.filter((k) => k !== key) };
}

export function setSkipped(plan: WeekPlan, key: string, skipped: boolean): WeekPlan {
  const rest = plan.skipped.filter((k) => k !== key);
  return { ...plan, skipped: skipped ? [...rest, key] : rest };
}

/** "Woche zurücksetzen": nur Verschiebungen weg, eingetragene Trainings bleiben. */
export function resetWeek(plan: WeekPlan): WeekPlan {
  return emptyWeekPlan(plan.weekStart);
}

/** Dauerhaft ändern: ab dieser Woche gilt der neue Wochentag. */
export function applyPermanent(t: Template, weekStart: LocalDate, weekday: Weekday): Template {
  const schedule = t.schedule.filter((e) => e.fromWeek < weekStart);
  schedule.push({ fromWeek: weekStart, weekday });
  return { ...t, schedule };
}

export interface Hint {
  key: string;
  text: string;
}

/** Beintraining am Tag vor (oder am Tag) eines wichtigen Laufs. */
export function legsBeforeRunHints(items: readonly WeekItem[]): Hint[] {
  const hints: Hint[] = [];
  for (const leg of items) {
    if (!leg.legs || leg.status === 'skipped') continue;
    for (const run of items) {
      if (run.kind !== 'run' || !run.run?.key || run.status === 'skipped') continue;
      const d = diffDays(leg.date, run.date);
      if (d === 0 || d === 1) {
        const when = d === 0 ? 'am selben Tag wie der' : 'direkt vor dem';
        hints.push({ key: leg.key, text: `Beintraining ${when} Lauf am ${WEEKDAY_LONG[weekdayOf(run.date)]}.` });
      }
    }
  }
  return hints;
}

/** Bonus-Einheit direkt neben Brust- oder Rückentraining? */
export function bonusNeighbourHint(date: LocalDate, items: readonly WeekItem[]): string | null {
  const near = items.filter(
    (i) => i.nearBonusHint && i.status !== 'skipped' && Math.abs(diffDays(date, i.date)) <= 1,
  );
  if (near.length === 0) return null;
  const parts = near.map((i) => {
    const d = diffDays(date, i.date);
    if (d === 0) return `am selben Tag wie ${i.shortTitle}`;
    return `direkt ${d > 0 ? 'vor' : 'nach'} ${i.shortTitle} (${WEEKDAY_SHORT[weekdayOf(i.date)]})`;
  });
  return `Liegt ${parts.join(' und ')}. Dips und Klimmzüge belasten dieselben Muskeln – achte auf Erholung.`;
}
