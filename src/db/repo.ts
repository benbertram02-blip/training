import { addDays, weekStartOf, type LocalDate } from '../lib/date';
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
import type { RunLog, Session, SessionExercise, Settings, WeekPlan } from '../domain/types';
import { emptyWeekPlan, resolveWeek, type WeekItem } from '../domain/week';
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
): Promise<LastLog | null> {
  const list = await db.sessions.where('exerciseIds').equals(exerciseId).toArray();
  list.sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
  for (const s of list) {
    if (s.status !== 'done' || s.id === excludeSessionId) continue;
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
  if (Object.keys(plan.moves).length === 0 && plan.skipped.length === 0) {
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
