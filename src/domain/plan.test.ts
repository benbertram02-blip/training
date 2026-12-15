import { describe, expect, it } from 'vitest';
import {
  addPlanned,
  exerciseUsedInPlan,
  movePlanned,
  newPlannedExercise,
  newTemplate,
  removePlanned,
  updatePlanned,
} from './plan';
import { SEED_TEMPLATES } from './seed';
import { buildSessionExercise, newSession } from './session';
import { SEED_EXERCISES } from './seed';

const pull = SEED_TEMPLATES.find((t) => t.id === 'pull')!;

describe('Plan bearbeiten', () => {
  it('Wiederholungsbereich bleibt gültig', () => {
    const id = pull.exercises[0]!.id;
    let t = updatePlanned(pull, id, { repMin: 10 });
    expect(t.exercises[0]).toMatchObject({ repMin: 10, repMax: 10 });
    t = updatePlanned(t, id, { repMax: 5 });
    expect(t.exercises[0]).toMatchObject({ repMin: 5, repMax: 5 });
    t = updatePlanned(t, id, { sets: 0, restSec: 92 });
    expect(t.exercises[0]).toMatchObject({ sets: 1, restSec: 90 });
  });

  it('hinzufügen, verschieben, entfernen', () => {
    let t = newTemplate('n1', 5, '2026-12-14');
    t = addPlanned(t, newPlannedExercise('p1', 'butterfly'));
    t = addPlanned(t, newPlannedExercise('p2', 'dips'));
    t = movePlanned(t, 'p2', -1);
    expect(t.exercises.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(movePlanned(t, 'p2', -1)).toBe(t);
    t = removePlanned(t, 'p2');
    expect(t.exercises.map((p) => p.id)).toEqual(['p1']);
  });

  it('eine Übung ist nicht ihre eigene Alternative', () => {
    const t = updatePlanned(pull, pull.exercises[4]!.id, { alternatives: ['cable-crunch', 'bauchmaschine', 'bauchmaschine'] });
    expect(t.exercises[4]!.alternatives).toEqual(['bauchmaschine']);
  });

  it('Planänderung ändert kein bestehendes Training (Kopie der Vorgaben)', () => {
    const planned = pull.exercises[0]!;
    const ex = SEED_EXERCISES.find((e) => e.id === planned.exerciseId)!;
    let n = 0;
    const session = newSession({
      id: 's',
      templateId: 'pull',
      name: pull.name,
      isBonus: false,
      date: '2026-12-15',
      now: 1,
      bodyweightKg: 81,
      slotWeek: null,
      slotKey: null,
      exercises: [buildSessionExercise(planned, ex, null, () => `id${n++}`)],
    });
    const changed = updatePlanned(pull, planned.id, { sets: 5, repMin: 10, repMax: 12 });
    expect(changed.exercises[0]!.sets).toBe(5);
    expect(session.exercises[0]!.target).toMatchObject({ sets: 3, repMin: 6, repMax: 8 });
    expect(session.exercises[0]!.sets.filter((s) => s.kind === 'work')).toHaveLength(3);
  });

  it('verwendete Übungen erkennen', () => {
    expect(exerciseUsedInPlan('bauchmaschine', SEED_TEMPLATES)).toBe(true);
    expect(exerciseUsedInPlan('gibt-es-nicht', SEED_TEMPLATES)).toBe(false);
  });
});
