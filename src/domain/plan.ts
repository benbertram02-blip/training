import type { LocalDate } from '../lib/date';
import type { Exercise, PlannedExercise, Template } from './types';

/**
 * Plan bearbeiten. Trainings speichern eine Kopie der Vorgaben –
 * deshalb ändert nichts hier ein altes oder laufendes Training.
 */

export function newTemplate(id: string, order: number, weekStart: LocalDate): Template {
  return {
    id,
    name: 'Neue Einheit',
    shortName: 'Neu',
    kind: 'regular',
    schedule: [{ fromWeek: weekStart, weekday: null }],
    exercises: [],
    nearBonusHint: false,
    legs: false,
    order,
  };
}

export function newPlannedExercise(id: string, exerciseId: string): PlannedExercise {
  return { id, exerciseId, sets: 3, warmupSets: 0, repMin: 6, repMax: 8, restSec: 90, stepKg: 2.5, alternatives: [] };
}

export function newExercise(id: string, name: string): Exercise {
  return { id, name, loadType: 'weight', countsBodyweight: false, perSide: false, muscles: [], note: '' };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Werte in sinnvollen Grenzen halten (passend zur Prüfung beim Import). */
export function normalizePlanned(p: PlannedExercise): PlannedExercise {
  const repMin = clamp(Math.round(p.repMin), 1, 100);
  const repMax = clamp(Math.round(p.repMax), repMin, 100);
  return {
    ...p,
    sets: clamp(Math.round(p.sets), 1, 20),
    warmupSets: clamp(Math.round(p.warmupSets), 0, 10),
    repMin,
    repMax,
    restSec: clamp(Math.round(p.restSec / 5) * 5, 0, 3600),
    stepKg: clamp(Math.round(p.stepKg * 100) / 100, 0.25, 100),
    alternatives: [...new Set(p.alternatives.filter((a) => a !== p.exerciseId))],
  };
}

export function updatePlanned(t: Template, plannedId: string, patch: Partial<PlannedExercise>): Template {
  return {
    ...t,
    exercises: t.exercises.map((p) => {
      if (p.id !== plannedId) return p;
      const next = { ...p, ...patch };
      // Min größer als Max? Dann Max mitziehen (und umgekehrt).
      if (patch.repMin !== undefined && next.repMin > next.repMax) next.repMax = next.repMin;
      if (patch.repMax !== undefined && next.repMax < next.repMin) next.repMin = next.repMax;
      return normalizePlanned(next);
    }),
  };
}

export function addPlanned(t: Template, p: PlannedExercise): Template {
  return { ...t, exercises: [...t.exercises, normalizePlanned(p)] };
}

export function removePlanned(t: Template, plannedId: string): Template {
  return { ...t, exercises: t.exercises.filter((p) => p.id !== plannedId) };
}

export function movePlanned(t: Template, plannedId: string, dir: -1 | 1): Template {
  const i = t.exercises.findIndex((p) => p.id === plannedId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= t.exercises.length) return t;
  const list = [...t.exercises];
  [list[i], list[j]] = [list[j]!, list[i]!];
  return { ...t, exercises: list };
}

/** Wird die Übung irgendwo verwendet (Plan, Alternativen)? Dann nicht löschen. */
export function exerciseUsedInPlan(exerciseId: string, templates: readonly Template[]): boolean {
  return templates.some((t) => t.exercises.some((p) => p.exerciseId === exerciseId || p.alternatives.includes(exerciseId)));
}
