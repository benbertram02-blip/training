import { round2 } from '../lib/format';
import type { SessionExercise, SessionTarget } from './types';

export type Suggestion =
  | { kind: 'increase'; weightKg: number; previousKg: number; reps: number }
  | { kind: 'reps'; weightKg: number; reps: number[] };

export function doneWorkSets(ex: SessionExercise) {
  return ex.sets.filter((s) => s.kind === 'work' && s.done && s.weightKg !== null && s.reps !== null) as Array<
    SessionExercise['sets'][number] & { weightKg: number; reps: number }
  >;
}

/**
 * Steigerungsvorschlag nach doppelter Progression:
 * – alle Arbeitssätze an der oberen Grenze → etwas mehr Gewicht
 * – sonst gleiches Gewicht, je Satz eine Wiederholung mehr anpeilen
 * Gibt null zurück, wenn es noch keine Werte gibt.
 */
export function suggestNext(last: SessionExercise | null, target: SessionTarget): Suggestion | null {
  if (!last || last.skipped) return null;
  const work = doneWorkSets(last);
  if (work.length === 0) return null;
  const base = Math.max(...work.map((s) => s.weightKg));
  const allAtTop = work.length >= target.sets && work.every((s) => s.reps >= target.repMax);
  if (allAtTop) {
    return { kind: 'increase', weightKg: round2(base + target.stepKg), previousKg: base, reps: target.repMin };
  }
  const reps: number[] = [];
  for (let i = 0; i < target.sets; i++) {
    const prev = (work[i] ?? work[work.length - 1])!.reps;
    reps.push(Math.min(target.repMax, Math.max(target.repMin, prev + 1)));
  }
  return { kind: 'reps', weightKg: base, reps };
}
