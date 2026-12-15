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
import type { PlannedExtra, RunLog, Session, Template, WeekPlan } from './types';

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
export const isExtraKey = (key: string) => key.startsWith('b:');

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

  // Eingeplante Bonus-Einheiten
  const tById = new Map(templates.map((t) => [t.id, t]));
  for (const extra of plan.extras ?? []) {
    const t = tById.get(extra.templateId);
    if (!t) continue;
    const linked = input.sessions.filter((s) => s.slotWeek === weekStart && s.slotKey === extra.key);
    const session = linked.find((s) => s.status === 'done') ?? linked.find((s) => s.status === 'active') ?? null;
    let status: ItemStatus;
    if (session) status = session.status === 'done' ? 'done' : 'active';
    else if (extra.date < today) status = 'skipped';
    else status = 'planned';
    const date = session ? session.date : extra.date;
    items.push({
      key: extra.key,
      kind: 'strength',
      date,
      originalDate: extra.date,
      moved: false,
      status,
      title: t.name,
      shortTitle: t.kind === 'bonus' ? 'Bonus' : t.shortName,
      templateId: t.id,
      sessionId: session?.id ?? null,
      run: null,
      runLog: null,
      isBonus: t.kind === 'bonus',
      legs: t.legs,
      nearBonusHint: t.nearBonusHint,
    });
  }

  // Bonus und ungeplante Trainings erscheinen an ihrem Tag – auch solche, deren
  // Termin es nicht mehr gibt (z. B. Plan geändert): Eingetragenes verschwindet nie.
  const shown = new Set(items.map((i) => i.sessionId).filter((id): id is string => id !== null));
  for (const s of input.sessions) {
    if (shown.has(s.id) || s.date < weekStart || s.date > weekEnd) continue;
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
  let extras = plan.extras ? [...plan.extras] : undefined;
  const setDate = (it: WeekItem, d: LocalDate) => {
    if (isExtraKey(it.key)) {
      // Eingeplanter Bonus: Datum direkt ändern
      extras = (extras ?? []).map((e) => (e.key === it.key ? { ...e, date: d } : e));
    } else if (d === it.originalDate) delete moves[it.key];
    else moves[it.key] = d;
  };
  const swapped = mode === 'swap' ? conflictsAt(items, key, toDate) : [];
  for (const c of swapped) setDate(c, item.date);
  setDate(item, toDate);
  const skippedKeys = new Set([key, ...swapped.map((c) => c.key)]);
  const next: WeekPlan = { ...plan, moves, skipped: plan.skipped.filter((k) => !skippedKeys.has(k)) };
  if (extras) next.extras = extras;
  return next;
}

/** Bonus (oder andere Einheit) zusätzlich an einem Tag einplanen. */
export function addExtra(plan: WeekPlan, extra: PlannedExtra): WeekPlan {
  if (!isExtraKey(extra.key)) throw new Error('Ungültiger Schlüssel');
  const offset = diffDays(plan.weekStart, extra.date);
  if (offset < 0 || offset > 6) throw new Error('Einplanen geht nur innerhalb der Woche.');
  return { ...plan, extras: [...(plan.extras ?? []).filter((e) => e.key !== extra.key), extra] };
}

export function removeExtra(plan: WeekPlan, key: string): WeekPlan {
  return { ...plan, extras: (plan.extras ?? []).filter((e) => e.key !== key) };
}

/** Leer = nichts mehr anders als im Grundplan. */
export function isEmptyWeekPlan(plan: WeekPlan): boolean {
  return Object.keys(plan.moves).length === 0 && plan.skipped.length === 0 && (plan.extras ?? []).length === 0;
}

/** Wie die Woche nach dem Verschieben aussähe (für Hinweise vor dem Bestätigen). */
export function previewMove(items: readonly WeekItem[], key: string, toDate: LocalDate, mode: MoveMode): WeekItem[] {
  const item = items.find((i) => i.key === key);
  if (!item) return [...items];
  const swapped = new Set(mode === 'swap' ? conflictsAt(items, key, toDate).map((c) => c.key) : []);
  return items.map((i) => {
    if (i.key === key) return { ...i, date: toDate, status: i.status === 'skipped' ? 'planned' : i.status };
    if (swapped.has(i.key)) return { ...i, date: item.date };
    return i;
  });
}

/** Offener Termin einer Einheit in der Woche – wird beim Nachtragen damit erledigt. */
export function openSlotFor(items: readonly WeekItem[], templateId: string): WeekItem | null {
  return (
    items.find(
      (i) => i.templateId === templateId && !i.sessionId && !i.key.startsWith('x:') && (i.status === 'planned' || i.status === 'skipped'),
    ) ?? null
  );
}

export function setSkipped(plan: WeekPlan, key: string, skipped: boolean): WeekPlan {
  const rest = plan.skipped.filter((k) => k !== key);
  return { ...plan, skipped: skipped ? [...rest, key] : rest };
}

/**
 * "Woche zurücksetzen": Verschiebungen, Auslassungen und eingeplante Extras weg.
 * Eingetragene Trainings bleiben (sie hängen an der Sitzung, nicht am Plan).
 */
export function resetWeek(plan: WeekPlan): WeekPlan {
  return emptyWeekPlan(plan.weekStart);
}

/** Dauerhaft ändern: ab dieser Woche gilt der neue Wochentag. */
export function applyPermanent(t: Template, weekStart: LocalDate, weekday: Weekday | null): Template {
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
