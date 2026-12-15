import type { LocalDate } from '../lib/date';
import { round2 } from '../lib/format';
import { effectiveLoad, epley1RM } from './load';
import type { Exercise, PlannedExercise, Session, SessionExercise, SetEntry, SetKind } from './types';

/** Reine Funktionen rund um ein Training. Sie verändern nie das Original. */

export type MakeId = () => string;
export const defaultMakeId: MakeId = () => crypto.randomUUID();

export const WARMUP_REST_SEC = 60;

function doneOfKind(ex: SessionExercise | null, kind: SetKind): SetEntry[] {
  if (!ex) return [];
  return ex.sets.filter((s) => s.kind === kind && s.done);
}

/** Satzzeilen mit den Werten vom letzten Mal vorausfüllen. */
export function prefillSets(
  counts: { sets: number; warmupSets: number },
  exercise: Pick<Exercise, 'loadType'>,
  last: SessionExercise | null,
  makeId: MakeId,
): SetEntry[] {
  const lastWarm = doneOfKind(last, 'warmup');
  const lastWork = doneOfKind(last, 'work');
  const fallbackWeight = exercise.loadType === 'added' ? 0 : null;
  const sets: SetEntry[] = [];
  const warmCount = Math.max(counts.warmupSets, 0);
  for (let i = 0; i < warmCount; i++) {
    const src = lastWarm[i] ?? lastWarm[lastWarm.length - 1];
    sets.push({
      id: makeId(),
      kind: 'warmup',
      weightKg: src?.weightKg ?? fallbackWeight,
      reps: src?.reps ?? null,
      done: false,
      doneAt: null,
    });
  }
  for (let i = 0; i < counts.sets; i++) {
    const src = lastWork[i] ?? lastWork[lastWork.length - 1];
    sets.push({
      id: makeId(),
      kind: 'work',
      weightKg: src?.weightKg ?? fallbackWeight,
      reps: src?.reps ?? null,
      done: false,
      doneAt: null,
    });
  }
  return sets;
}

export function buildSessionExercise(
  planned: PlannedExercise,
  exercise: Exercise,
  last: SessionExercise | null,
  makeId: MakeId,
): SessionExercise {
  return {
    key: makeId(),
    exerciseId: exercise.id,
    name: exercise.name,
    loadType: exercise.loadType,
    countsBodyweight: exercise.countsBodyweight,
    perSide: exercise.perSide,
    muscles: [...exercise.muscles],
    target: {
      sets: planned.sets,
      repMin: planned.repMin,
      repMax: planned.repMax,
      restSec: planned.restSec,
      stepKg: planned.stepKg,
    },
    alternatives: [...planned.alternatives],
    skipped: false,
    swappedFrom: null,
    sets: prefillSets(planned, exercise, last, makeId),
  };
}

export function exerciseIdsOf(exercises: SessionExercise[]): string[] {
  return [...new Set(exercises.map((e) => e.exerciseId))];
}

/** Erste offene Satzzeile (für "hier geht es weiter"). */
export function firstOpenSetId(session: Pick<Session, 'exercises'>, afterSetId?: string): string | null {
  const all = session.exercises.filter((e) => !e.skipped).flatMap((e) => e.sets);
  let start = 0;
  if (afterSetId) {
    const idx = all.findIndex((s) => s.id === afterSetId);
    if (idx >= 0) start = idx + 1;
  }
  for (let i = start; i < all.length; i++) if (!all[i]!.done) return all[i]!.id;
  for (let i = 0; i < start; i++) if (!all[i]!.done) return all[i]!.id;
  return null;
}

export function findSet(session: Session, setId: string): { ex: SessionExercise; set: SetEntry; index: number } | null {
  for (const ex of session.exercises) {
    const index = ex.sets.findIndex((s) => s.id === setId);
    if (index >= 0) return { ex, set: ex.sets[index]!, index };
  }
  return null;
}

function mapExercise(session: Session, exKey: string, fn: (ex: SessionExercise) => SessionExercise): Session {
  return { ...session, exercises: session.exercises.map((e) => (e.key === exKey ? fn(e) : e)) };
}

function mapSet(session: Session, setId: string, fn: (s: SetEntry) => SetEntry): Session {
  return {
    ...session,
    exercises: session.exercises.map((e) =>
      e.sets.some((s) => s.id === setId) ? { ...e, sets: e.sets.map((s) => (s.id === setId ? fn(s) : s)) } : e,
    ),
  };
}

export function updateSet(session: Session, setId: string, patch: Partial<Pick<SetEntry, 'weightKg' | 'reps'>>): Session {
  return mapSet(session, setId, (s) => ({ ...s, ...patch }));
}

/**
 * +/- Tasten. Rechnet mit dem gespeicherten Wert, damit schnelles
 * Mehrfachtippen jeden Tipp zählt.
 */
export function stepSet(session: Session, setId: string, field: 'weightKg' | 'reps', delta: number): Session {
  const found = findSet(session, setId);
  if (!found) return session;
  const cur = found.set[field];
  let next: number;
  if (cur === null) {
    next = field === 'reps' ? found.ex.target.repMin : Math.max(0, delta);
  } else {
    next = Math.max(0, round2(cur + delta));
  }
  if (field === 'reps') next = Math.round(next);
  return next === cur ? session : updateSet(session, setId, { [field]: next });
}

/** Satz abhaken: speichert, startet die Pause, springt zum nächsten Satz. */
export function completeSet(session: Session, setId: string, now: number): Session {
  const found = findSet(session, setId);
  if (!found || found.set.done) return session;
  const { ex, set } = found;
  if (set.weightKg === null || set.reps === null) return session;
  let next = mapSet(session, setId, (s) => ({ ...s, done: true, doneAt: now }));
  // Noch leere Folgesätze (erstes Mal, kein Verlauf) übernehmen diesen Satz – dann reicht wieder ein Tipp.
  const idx = ex.sets.findIndex((s) => s.id === setId);
  const fill = new Set(ex.sets.slice(idx + 1).filter((s) => s.kind === set.kind && !s.done && s.reps === null).map((s) => s.id));
  if (fill.size > 0) {
    next = {
      ...next,
      exercises: next.exercises.map((e) =>
        e.key === ex.key
          ? { ...e, sets: e.sets.map((s) => (fill.has(s.id) ? { ...s, weightKg: set.weightKg, reps: set.reps } : s)) }
          : e,
      ),
    };
  }
  const restSec = set.kind === 'warmup' ? Math.min(WARMUP_REST_SEC, ex.target.restSec) : ex.target.restSec;
  next = {
    ...next,
    restTimer: restSec > 0 ? { endsAt: now + restSec * 1000, durationSec: restSec, exerciseKey: ex.key } : null,
  };
  return { ...next, activeSetId: firstOpenSetId(next, setId) };
}

export function uncompleteSet(session: Session, setId: string): Session {
  const next = mapSet(session, setId, (s) => ({ ...s, done: false, doneAt: null }));
  return { ...next, activeSetId: setId };
}

export function toggleSetKind(session: Session, setId: string): Session {
  return mapSet(session, setId, (s) => ({ ...s, kind: s.kind === 'work' ? 'warmup' : 'work' }));
}

export function addSet(session: Session, exKey: string, kind: SetKind, makeId: MakeId): { session: Session; setId: string } {
  const id = makeId();
  const next = mapExercise(session, exKey, (ex) => {
    const sameKind = ex.sets.filter((s) => s.kind === kind);
    const src = sameKind[sameKind.length - 1] ?? ex.sets[ex.sets.length - 1];
    const set: SetEntry = {
      id,
      kind,
      weightKg: src?.weightKg ?? (ex.loadType === 'added' ? 0 : null),
      reps: src?.reps ?? null,
      done: false,
      doneAt: null,
    };
    // Aufwärmsätze vor die Arbeitssätze, Arbeitssätze ans Ende.
    if (kind === 'warmup') {
      const lastWarm = ex.sets.map((s) => s.kind).lastIndexOf('warmup');
      const sets = [...ex.sets];
      sets.splice(lastWarm + 1, 0, set);
      return { ...ex, sets };
    }
    return { ...ex, sets: [...ex.sets, set] };
  });
  return { session: { ...next, activeSetId: id }, setId: id };
}

export interface RemovedSet {
  exKey: string;
  index: number;
  set: SetEntry;
}

export function removeSet(session: Session, setId: string): { session: Session; removed: RemovedSet | null } {
  for (const ex of session.exercises) {
    const index = ex.sets.findIndex((s) => s.id === setId);
    if (index >= 0) {
      const next = mapExercise(session, ex.key, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
      const activeSetId = session.activeSetId === setId ? firstOpenSetId(next) : session.activeSetId;
      return { session: { ...next, activeSetId }, removed: { exKey: ex.key, index, set: ex.sets[index]! } };
    }
  }
  return { session, removed: null };
}

export function restoreSet(session: Session, removed: RemovedSet): Session {
  return mapExercise(session, removed.exKey, (ex) => {
    if (ex.sets.some((s) => s.id === removed.set.id)) return ex;
    const sets = [...ex.sets];
    sets.splice(Math.min(removed.index, sets.length), 0, removed.set);
    return { ...ex, sets };
  });
}

export function setSkipped(session: Session, exKey: string, skipped: boolean): Session {
  const next = mapExercise(session, exKey, (ex) => ({ ...ex, skipped }));
  return { ...next, activeSetId: firstOpenSetId(next) };
}

export function moveExercise(session: Session, exKey: string, dir: -1 | 1): Session {
  const i = session.exercises.findIndex((e) => e.key === exKey);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= session.exercises.length) return session;
  const exercises = [...session.exercises];
  [exercises[i], exercises[j]] = [exercises[j]!, exercises[i]!];
  return { ...session, exercises };
}

/** Übung nur für heute tauschen. Satzanzahl bleibt, Werte kommen vom Verlauf der neuen Übung. */
export function swapExercise(
  session: Session,
  exKey: string,
  exercise: Exercise,
  last: SessionExercise | null,
  makeId: MakeId,
): Session {
  const next = mapExercise(session, exKey, (ex) => {
    const warmupSets = ex.sets.filter((s) => s.kind === 'warmup').length;
    const sets = ex.sets.filter((s) => s.kind === 'work').length || ex.target.sets;
    const original = ex.swappedFrom ?? ex.exerciseId;
    return {
      ...ex,
      exerciseId: exercise.id,
      name: exercise.name,
      loadType: exercise.loadType,
      countsBodyweight: exercise.countsBodyweight,
      perSide: exercise.perSide,
      muscles: [...exercise.muscles],
      skipped: false,
      swappedFrom: original === exercise.id ? null : original,
      sets: prefillSets({ sets, warmupSets }, exercise, last, makeId),
    };
  });
  return { ...next, exerciseIds: exerciseIdsOf(next.exercises), activeSetId: firstOpenSetId(next) };
}

export function adjustTimer(session: Session, deltaSec: number, now: number): Session {
  const t = session.restTimer;
  if (!t) return session;
  const endsAt = Math.max(now, t.endsAt + deltaSec * 1000);
  return { ...session, restTimer: { ...t, endsAt, durationSec: Math.max(0, t.durationSec + deltaSec) } };
}

export function clearTimer(session: Session): Session {
  return { ...session, restTimer: null };
}

/** Training abschließen. Nicht abgehakte Sätze werden nicht gespeichert. */
export function finishSession(session: Session, now: number): Session {
  const exercises = session.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) }));
  return {
    ...session,
    exercises,
    exerciseIds: exerciseIdsOf(exercises),
    status: 'done',
    finishedAt: session.finishedAt ?? now,
    restTimer: null,
    activeSetId: null,
  };
}

export function countOpenSets(session: Session): number {
  return session.exercises.filter((e) => !e.skipped).reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
}

export interface NewSessionInput {
  id: string;
  templateId: string;
  name: string;
  isBonus: boolean;
  date: LocalDate;
  now: number;
  bodyweightKg: number | null;
  slotWeek: LocalDate | null;
  slotKey: string | null;
  exercises: SessionExercise[];
}

export function newSession(input: NewSessionInput): Session {
  const s: Session = {
    id: input.id,
    templateId: input.templateId,
    name: input.name,
    isBonus: input.isBonus,
    date: input.date,
    startedAt: input.now,
    finishedAt: null,
    status: 'active',
    bodyweightKg: input.bodyweightKg,
    slotWeek: input.slotWeek,
    slotKey: input.slotKey,
    exercises: input.exercises,
    exerciseIds: exerciseIdsOf(input.exercises),
    restTimer: null,
    activeSetId: null,
    note: '',
  };
  return { ...s, activeSetId: firstOpenSetId(s) };
}

// ---------- Auswertung ----------

export interface ExerciseBest {
  maxLoad: number | null;
  best1RM: number | null;
}

/**
 * Bestwerte einer Übung. Verglichen wird das eingetragene Gewicht – bei Dips/Klimmzügen also nur das
 * Zusatzgewicht, damit ein anderes Körpergewicht keine Bestwerte erzeugt oder verhindert.
 * Ein 1RM gibt es nur bei normalem Gewicht.
 */
export function bestOf(ex: SessionExercise): ExerciseBest {
  let maxLoad: number | null = null;
  let best1RM: number | null = null;
  for (const s of ex.sets) {
    if (s.kind !== 'work' || !s.done || s.weightKg === null || s.reps === null || s.reps <= 0) continue;
    const load = s.weightKg;
    if (maxLoad === null || load > maxLoad) maxLoad = load;
    if (ex.loadType !== 'weight') continue;
    const e = epley1RM(load, s.reps);
    if (e !== null && (best1RM === null || e > best1RM)) best1RM = e;
  }
  return { maxLoad, best1RM };
}

export function sessionVolume(session: Session): number {
  let v = 0;
  for (const ex of session.exercises) {
    for (const s of ex.sets) {
      if (s.kind !== 'work' || !s.done || s.weightKg === null || s.reps === null) continue;
      const load = effectiveLoad(ex, s.weightKg, session.bodyweightKg) ?? 0;
      v += load * s.reps;
    }
  }
  return round2(v);
}

export function workSetCount(session: Session): number {
  return session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind === 'work' && s.done).length, 0);
}

export interface PersonalRecord {
  exerciseId: string;
  name: string;
  kind: 'load' | 'e1rm';
  /** Bei Zusatzgewicht: Wert ist das Zusatzgewicht */
  added: boolean;
  value: number;
  previous: number;
}

export interface SessionSummary {
  durationSec: number;
  workSets: number;
  volumeKg: number;
  records: PersonalRecord[];
}

/** Zusammenfassung mit neuen Bestwerten (nur wenn es schon frühere Werte gab). */
export function summarize(session: Session, history: readonly Session[]): SessionSummary {
  const end = session.finishedAt ?? Date.now();
  const records: PersonalRecord[] = [];
  const seen = new Set<string>();
  for (const ex of session.exercises) {
    if (seen.has(ex.exerciseId)) continue;
    seen.add(ex.exerciseId);
    const now = bestOf(ex);
    let prevLoad: number | null = null;
    let prev1RM: number | null = null;
    for (const h of history) {
      if (h.id === session.id || h.status !== 'done' || h.startedAt >= session.startedAt) continue;
      for (const hx of h.exercises) {
        if (hx.exerciseId !== ex.exerciseId) continue;
        const b = bestOf(hx);
        if (b.maxLoad !== null && (prevLoad === null || b.maxLoad > prevLoad)) prevLoad = b.maxLoad;
        if (b.best1RM !== null && (prev1RM === null || b.best1RM > prev1RM)) prev1RM = b.best1RM;
      }
    }
    if (now.maxLoad !== null && prevLoad !== null && now.maxLoad > prevLoad) {
      records.push({
        exerciseId: ex.exerciseId,
        name: ex.name,
        kind: 'load',
        added: ex.loadType === 'added',
        value: now.maxLoad,
        previous: prevLoad,
      });
    } else if (now.best1RM !== null && prev1RM !== null && now.best1RM > prev1RM) {
      records.push({
        exerciseId: ex.exerciseId,
        name: ex.name,
        kind: 'e1rm',
        added: false,
        value: now.best1RM,
        previous: prev1RM,
      });
    }
  }
  return {
    durationSec: Math.round((end - session.startedAt) / 1000),
    workSets: workSetCount(session),
    volumeKg: sessionVolume(session),
    records,
  };
}
