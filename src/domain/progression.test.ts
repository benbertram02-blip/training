import { describe, expect, it } from 'vitest';
import { suggestNext } from './progression';
import type { SessionExercise, SetEntry } from './types';

const target = { sets: 3, repMin: 6, repMax: 8, restSec: 150, stepKg: 2.5 };

let n = 0;
const set = (kind: SetEntry['kind'], weightKg: number, reps: number, done = true): SetEntry => ({
  id: `s${n++}`,
  kind,
  weightKg,
  reps,
  done,
  doneAt: done ? 1 : null,
});

const exercise = (sets: SetEntry[], loadType: 'weight' | 'added' = 'weight'): SessionExercise => ({
  key: 'k',
  exerciseId: 'x',
  name: 'X',
  loadType,
  countsBodyweight: loadType === 'added',
  perSide: false,
  muscles: [],
  target,
  alternatives: [],
  skipped: false,
  swappedFrom: null,
  sets,
});

describe('Steigerungsvorschlag', () => {
  it('alle Arbeitssätze mit 8 Wdh. → mehr Gewicht', () => {
    const s = suggestNext(exercise([set('work', 60, 8), set('work', 60, 8), set('work', 60, 8)]), target);
    expect(s).toEqual({ kind: 'increase', weightKg: 62.5, previousKg: 60, reps: 6 });
  });

  it('Aufwärmsätze zählen nicht', () => {
    const s = suggestNext(
      exercise([set('warmup', 30, 3), set('work', 60, 8), set('work', 60, 8), set('work', 60, 8)]),
      target,
    );
    expect(s?.kind).toBe('increase');
  });

  it('nicht überall 8 → gleiches Gewicht, je Satz eine Wdh. mehr', () => {
    const s = suggestNext(exercise([set('work', 60, 8), set('work', 60, 7), set('work', 60, 6)]), target);
    expect(s).toEqual({ kind: 'reps', weightKg: 60, reps: [8, 8, 7] });
  });

  it('zu wenige Arbeitssätze → keine Erhöhung', () => {
    const s = suggestNext(exercise([set('work', 60, 8), set('work', 60, 8)]), target);
    expect(s?.kind).toBe('reps');
  });

  it('nicht abgehakte Sätze zählen nicht', () => {
    const s = suggestNext(exercise([set('work', 60, 8), set('work', 60, 8), set('work', 60, 8, false)]), target);
    expect(s?.kind).toBe('reps');
  });

  it('Zusatzgewicht 0 → +2,5 kg', () => {
    const s = suggestNext(exercise([set('work', 0, 8), set('work', 0, 9), set('work', 0, 8)], 'added'), target);
    expect(s).toEqual({ kind: 'increase', weightKg: 2.5, previousKg: 0, reps: 6 });
  });

  it('ohne Verlauf kein Vorschlag', () => {
    expect(suggestNext(null, target)).toBeNull();
    expect(suggestNext(exercise([]), target)).toBeNull();
  });
});
