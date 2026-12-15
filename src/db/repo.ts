import { addDays, parseLocal, weekdayOf, weekStartOf, type LocalDate } from '../lib/date';
import { bodyweightAt } from '../domain/load';
import { defaultSettings } from '../domain/seed';
import {
  buildSessionExercise,
  defaultMakeId,
  exerciseIdsOf,
  finishSession as finishPure,
  newSession,
  type MakeId,
} from '../domain/session';
import type { Exercise, RunLog, Session, SessionExercise, Settings, Template, WeekPlan } from '../domain/types';
import {
  addExtra,
  applyMove,
  applyPermanent,
  canMove,
  conflictsAt,
  emptyWeekPlan,
  isEmptyWeekPlan,
  removeExtra,
  resolveWeek,
  setSkipped,
  type MoveMode,
  type WeekItem,
} from '../domain/week';
import type { AppDB } from './db';

/** Alle Lese- und Schreibzugriffe. Jede Änderung wird sofort gespeichert. */

export async function getSettings(db: AppDB): Promise<Settings> {
  const s = await db.settings.get('app');
  if (s) return s;
  const fresh = defaultSettings(Date.now());
  await db.settings.put(fresh);
  return fresh;
}

export async function updateSettings(db: AppDB, patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = await getSettings(db);
    await db.settings.put({ ...current, ...patch });
  });
}

export async function addBodyweight(db: AppDB, kg: number, date: LocalDate, makeId: MakeId = defaultMakeId) {
  await db.transaction('rw', db.bodyweights, async () => {
    // Pro Tag ein Wert: ein neuer Eintrag am selben Tag ersetzt den alten.
    const sameDay = await db.bodyweights.where('date').equals(date).toArray();
    await db.bodyweights.bulkDelete(sameDay.map((e) => e.id));
    await db.bodyweights.add({ id: makeId(), date, kg });
  });
}

export async function currentBodyweight(db: AppDB, date: LocalDate): Promise<number | null> {
  return bodyweightAt(await db.bodyweights.toArray(), date);
}

export interface LastLog {
  session: Session;
  exercise: SessionExercise;
}

/** Letztes abgeschlossenes Training mit erledigten Sätzen dieser Übung. */
export async function lastExerciseLog(
  db: AppDB,
  exerciseId: string,
  excludeSessionId?: string,
  /** Nur Trainings vor diesem Zeitpunkt (beim Bearbeiten alter Trainings) */
  before?: { date: LocalDate; startedAt: number },
): Promise<LastLog | null> {
  const list = await db.sessions.where('exerciseIds').equals(exerciseId).toArray();
  list.sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
  for (const s of list) {
    if (s.status !== 'done' || s.id === excludeSessionId) continue;
    if (before && (s.date > before.date || (s.date === before.date && s.startedAt >= before.startedAt))) continue;
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped && e.sets.some((x) => x.done));
    if (ex) return { session: s, exercise: ex };
  }
  return null;
}

export async function activeSession(db: AppDB): Promise<Session | undefined> {
  return db.sessions.where('status').equals('active').first();
}

export interface StartInput {
  templateId: string;
  date: LocalDate;
  slotWeek: LocalDate | null;
  slotKey: string | null;
  now: number;
  makeId?: MakeId;
}

/**
 * Training starten. Läuft schon eins, wird dieses zurückgegeben –
 * so entsteht auch bei Doppeltippen nie ein zweites.
 */
export async function startSession(db: AppDB, input: StartInput): Promise<string> {
  const makeId = input.makeId ?? defaultMakeId;
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.bodyweights], async () => {
    const running = await activeSession(db);
    if (running) return running.id;
    const t = await db.templates.get(input.templateId);
    if (!t) throw new Error('Diese Einheit gibt es nicht mehr.');
    const catalog = await db.exercises.bulkGet(t.exercises.map((p) => p.exerciseId));
    const bw = bodyweightAt(await db.bodyweights.toArray(), input.date);
    const exercises: SessionExercise[] = [];
    for (let i = 0; i < t.exercises.length; i++) {
      const planned = t.exercises[i]!;
      const ex = catalog[i];
      if (!ex) continue;
      const last = await lastExerciseLog(db, ex.id);
      exercises.push(buildSessionExercise(planned, ex, last?.exercise ?? null, makeId));
    }
    const session = newSession({
      id: makeId(),
      templateId: t.id,
      name: t.name,
      isBonus: t.kind === 'bonus',
      date: input.date,
      now: input.now,
      bodyweightKg: bw,
      slotWeek: input.slotWeek,
      slotKey: input.slotKey,
      exercises,
    });
    await db.sessions.add(session);
    return session.id;
  });
}

/** Training lesen, ändern, sofort speichern – in einem Schritt. */
export async function mutateSession(
  db: AppDB,
  id: string,
  fn: (s: Session) => Session,
): Promise<Session | null> {
  return db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(id);
    if (!s) return null;
    const next = fn(s);
    if (next === s) return s;
    const withIds = { ...next, exerciseIds: exerciseIdsOf(next.exercises) };
    await db.sessions.put(withIds);
    return withIds;
  });
}

export async function finishSession(db: AppDB, id: string, now: number): Promise<Session | null> {
  return mutateSession(db, id, (s) => (s.status === 'done' ? s : finishPure(s, now)));
}

/**
 * Training nachtragen (z. B. vergessen einzutragen): wird als abgeschlossenes
 * Training angelegt und danach im Bearbeiten-Modus ausgefüllt.
 */
export async function createPastSession(
  db: AppDB,
  input: { templateId: string; date: LocalDate; slotWeek: LocalDate | null; slotKey: string | null; makeId?: MakeId },
): Promise<string> {
  const makeId = input.makeId ?? defaultMakeId;
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.bodyweights], async () => {
    if (input.slotKey && input.slotWeek) {
      const existing = await db.sessions.where('slotWeek').equals(input.slotWeek).toArray();
      const same = existing.find((s) => s.slotKey === input.slotKey);
      if (same) return same.id;
    }
    const t = await db.templates.get(input.templateId);
    if (!t) throw new Error('Diese Einheit gibt es nicht mehr.');
    const at = parseLocal(input.date).getTime();
    const catalog = await db.exercises.bulkGet(t.exercises.map((p) => p.exerciseId));
    const bw = bodyweightAt(await db.bodyweights.toArray(), input.date);
    const exercises: SessionExercise[] = [];
    for (let i = 0; i < t.exercises.length; i++) {
      const planned = t.exercises[i]!;
      const ex = catalog[i];
      if (!ex) continue;
      const last = await lastExerciseLog(db, ex.id, undefined, { date: input.date, startedAt: at });
      exercises.push(buildSessionExercise(planned, ex, last?.exercise ?? null, makeId));
    }
    const base = newSession({
      id: makeId(),
      templateId: t.id,
      name: t.name,
      isBonus: t.kind === 'bonus',
      date: input.date,
      now: at,
      bodyweightKg: bw,
      slotWeek: input.slotWeek,
      slotKey: input.slotKey,
      exercises,
    });
    // Abgeschlossen, aber mit offenen Sätzen zum Abhaken; Dauer unbekannt (Start = Ende).
    const session: Session = { ...base, status: 'done', finishedAt: at };
    await db.sessions.add(session);
    return session.id;
  });
}

/** Bearbeiten beenden: nicht abgehakte Sätze fallen weg, Zeitpunkte bleiben. */
export async function finishEdit(db: AppDB, id: string): Promise<Session | null> {
  return mutateSession(db, id, (s) => finishPure(s, s.finishedAt ?? s.startedAt));
}

/** Abgeschlossenes Training endgültig löschen (nur nach Rückfrage in der Oberfläche). */
export async function deleteSession(db: AppDB, id: string): Promise<void> {
  await db.sessions.delete(id);
}

export async function discardSession(db: AppDB, id: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(id);
    if (s && s.status === 'active') await db.sessions.delete(id);
  });
}

// ---------- Woche ----------

export async function getWeekPlan(db: AppDB, weekStart: LocalDate): Promise<WeekPlan> {
  return (await db.weekPlans.get(weekStart)) ?? emptyWeekPlan(weekStart);
}

export async function saveWeekPlan(db: AppDB, plan: WeekPlan): Promise<void> {
  if (isEmptyWeekPlan(plan)) {
    await db.weekPlans.delete(plan.weekStart);
  } else {
    await db.weekPlans.put(plan);
  }
}

export async function sessionsForWeek(db: AppDB, weekStart: LocalDate): Promise<Session[]> {
  const end = addDays(weekStart, 6);
  const [byDate, bySlot] = await Promise.all([
    db.sessions.where('date').between(weekStart, end, true, true).toArray(),
    db.sessions.where('slotWeek').equals(weekStart).toArray(),
  ]);
  const map = new Map<string, Session>();
  for (const s of [...byDate, ...bySlot]) map.set(s.id, s);
  return [...map.values()];
}

export async function loadWeek(db: AppDB, weekStart: LocalDate, today: LocalDate): Promise<WeekItem[]> {
  const [templates, weekPlan, sessions, runLogs] = await Promise.all([
    db.templates.toArray(),
    db.weekPlans.get(weekStart),
    sessionsForWeek(db, weekStart),
    db.runLogs.where('date').between(addDays(weekStart, -7), addDays(weekStart, 14), true, true).toArray(),
  ]);
  return resolveWeek({ weekStart, today, templates, weekPlan, sessions, runLogs });
}

/** Woche, in der ein Tag liegt, plus Nachbartage (für Hinweise am Wochenrand). */
export async function loadAround(db: AppDB, date: LocalDate, today: LocalDate): Promise<WeekItem[]> {
  const weeks = new Set([weekStartOf(addDays(date, -1)), weekStartOf(date), weekStartOf(addDays(date, 1))]);
  const all = await Promise.all([...weeks].map((w) => loadWeek(db, w, today)));
  return all.flat();
}

const WEEK_TABLES = (db: AppDB) => [db.weekPlans, db.templates, db.sessions, db.runLogs];

/** Wochenplan lesen, ändern, speichern – in einem Schritt. */
async function changeWeek(
  db: AppDB,
  weekStart: LocalDate,
  today: LocalDate,
  fn: (plan: WeekPlan, items: WeekItem[]) => WeekPlan | Promise<WeekPlan>,
): Promise<void> {
  await db.transaction('rw', WEEK_TABLES(db), async () => {
    const plan = await getWeekPlan(db, weekStart);
    const items = await loadWeek(db, weekStart, today);
    await saveWeekPlan(db, await fn(plan, items));
  });
}

export interface MoveInput {
  weekStart: LocalDate;
  today: LocalDate;
  key: string;
  toDate: LocalDate;
  mode: MoveMode;
  /** Ab dieser Woche dauerhaft an diesem Wochentag (nur feste Einheiten) */
  permanent: boolean;
}

/**
 * Termin verschieben. Nur diese Woche: Eintrag in weekPlans.
 * Dauerhaft: neuer Wochentag in der Einheit ab dieser Woche; frühere Wochen bleiben.
 */
export async function moveItem(db: AppDB, input: MoveInput): Promise<void> {
  const { weekStart, today, key, toDate, mode, permanent } = input;
  await changeWeek(db, weekStart, today, async (plan, items) => {
    const item = items.find((i) => i.key === key);
    if (!item || !canMove(item)) return plan;
    const swapped = mode === 'swap' ? conflictsAt(items, key, toDate) : [];
    let next = applyMove(plan, items, key, toDate, mode);
    if (!permanent) return next;
    const changes = [{ it: item, date: toDate }, ...swapped.map((c) => ({ it: c, date: item.date }))];
    for (const { it, date } of changes) {
      if (!it.key.startsWith('t:') || !it.templateId) continue;
      const t = await db.templates.get(it.templateId);
      if (!t || t.kind !== 'regular') continue;
      await db.templates.put(applyPermanent(t, weekStart, weekdayOf(date)));
      const moves = { ...next.moves };
      delete moves[it.key];
      next = { ...next, moves };
    }
    return next;
  });
}

export async function skipItem(db: AppDB, weekStart: LocalDate, today: LocalDate, key: string, skipped: boolean) {
  await changeWeek(db, weekStart, today, (plan) => setSkipped(plan, key, skipped));
}

export async function planExtra(
  db: AppDB,
  weekStart: LocalDate,
  today: LocalDate,
  templateId: string,
  date: LocalDate,
  makeId: MakeId = defaultMakeId,
) {
  await changeWeek(db, weekStart, today, (plan) => addExtra(plan, { key: `b:${makeId()}`, templateId, date }));
}

export async function removeExtraItem(db: AppDB, weekStart: LocalDate, today: LocalDate, key: string) {
  await changeWeek(db, weekStart, today, (plan) => removeExtra(plan, key));
}

/** Woche zurücksetzen: nur der Plan dieser Woche, nie eingetragene Trainings. */
export async function resetWeekPlan(db: AppDB, weekStart: LocalDate) {
  await db.weekPlans.delete(weekStart);
}

// ---------- Plan ----------

/** Einheit lesen, ändern, sofort speichern. Alte Trainings bleiben unberührt (eigene Kopie). */
export async function changeTemplate(db: AppDB, id: string, fn: (t: Template) => Template): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(id);
    if (!t) return;
    const next = fn(t);
    if (next !== t) await db.templates.put(next);
  });
}

export async function addTemplate(db: AppDB, t: Template): Promise<void> {
  await db.templates.add(t);
}

export async function saveExercise(db: AppDB, e: Exercise): Promise<void> {
  await db.exercises.put(e);
}

/** Übung löschen – nur wenn sie nirgends im Plan steht und nie trainiert wurde. */
export async function deleteExerciseIfUnused(db: AppDB, id: string): Promise<boolean> {
  return db.transaction('rw', [db.exercises, db.templates, db.sessions], async () => {
    const templates = await db.templates.toArray();
    const used = templates.some((t) => t.exercises.some((p) => p.exerciseId === id || p.alternatives.includes(id)));
    const trained = (await db.sessions.where('exerciseIds').equals(id).count()) > 0;
    if (used || trained) return false;
    await db.exercises.delete(id);
    return true;
  });
}

// ---------- Läufe ----------

export async function setRunDone(db: AppDB, runId: string, done: boolean, date: LocalDate, now: number) {
  await db.transaction('rw', db.runLogs, async () => {
    const current = await db.runLogs.get(runId);
    const next: RunLog = {
      runId,
      date: done ? date : (current?.date ?? date),
      done,
      km: current?.km ?? null,
      durationSec: current?.durationSec ?? null,
      updatedAt: now,
    };
    await db.runLogs.put(next);
  });
}

export async function updateRunDetails(
  db: AppDB,
  runId: string,
  patch: Partial<Pick<RunLog, 'km' | 'durationSec'>>,
  date: LocalDate,
  now: number,
) {
  await db.transaction('rw', db.runLogs, async () => {
    const current = await db.runLogs.get(runId);
    await db.runLogs.put({
      runId,
      date: current?.date ?? date,
      done: current?.done ?? false,
      km: current?.km ?? null,
      durationSec: current?.durationSec ?? null,
      ...patch,
      updatedAt: now,
    });
  });
}
