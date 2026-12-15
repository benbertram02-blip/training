import { describe, expect, it } from 'vitest';
import {
  exerciseOverview,
  exerciseSeries,
  goalPaceSec,
  lastWeeks,
  muscleSetsForWeek,
  runStats,
  shows1RM,
  trendOf,
} from './stats';
import type { Session, SessionExercise, SetEntry } from './types';

let n = 0;
function set(weightKg: number, reps: number, kind: SetEntry['kind'] = 'work', done = true): SetEntry {
  n += 1;
  return { id: `x${n}`, kind, weightKg, reps, done, doneAt: done ? 1 : null };
}

function ex(exerciseId: string, sets: SetEntry[], extra: Partial<SessionExercise> = {}): SessionExercise {
  return {
    key: `${exerciseId}-${n}`,
    exerciseId,
    name: exerciseId,
    loadType: 'weight',
    countsBodyweight: false,
    perSide: false,
    muscles: ['Rücken'],
    target: { sets: 3, repMin: 6, repMax: 8, restSec: 90, stepKg: 2.5 },
    alternatives: [],
    skipped: false,
    swappedFrom: null,
    sets,
    ...extra,
  };
}

function session(id: string, date: string, exercises: SessionExercise[], extra: Partial<Session> = {}): Session {
  return {
    id,
    templateId: 'pull',
    name: 'Rücken',
    isBonus: false,
    date,
    startedAt: Date.parse(`${date}T18:00:00+01:00`),
    finishedAt: Date.parse(`${date}T19:00:00+01:00`),
    status: 'done',
    bodyweightKg: 81,
    slotWeek: null,
    slotKey: null,
    exercises,
    exerciseIds: exercises.map((e) => e.exerciseId),
    restTimer: null,
    activeSetId: null,
    note: '',
    ...extra,
  };
}

const pull = (_bw: number, added: number, reps: number[]) =>
  ex(
    'klimmzuege',
    [set(0, 6, 'warmup'), ...reps.map((r) => set(added, r))],
    { loadType: 'added', countsBodyweight: true, muscles: ['Rücken', 'Bizeps'] },
  );

describe('Verlauf einer Übung', () => {
  it('Klimmzüge: nur das Zusatzgewicht zählt, kein 1RM, Aufwärmsätze zählen nicht', () => {
    const s = [session('a', '2026-12-08', [pull(81, 15, [8, 8, 7])])];
    const [p] = exerciseSeries(s, 'klimmzuege');
    expect(p!.maxLoad).toBe(15);
    expect(p!.topSet).toEqual({ weightKg: 15, reps: 8 });
    expect(p!.best1RM).toBeNull();
    expect(p!.workSets).toBe(3);
  });

  it('anderes Körpergewicht ändert nichts am Vergleich', () => {
    const s = [
      session('a', '2026-11-01', [pull(83, 15, [8])], { bodyweightKg: 83 }),
      session('b', '2026-12-08', [pull(81, 15, [8])], { bodyweightKg: 81 }),
    ];
    const series = exerciseSeries(s, 'klimmzuege');
    expect(series.map((p) => p.maxLoad)).toEqual([15, 15]);
    expect(trendOf(series, false)).toEqual({ metric: 'load', delta: 0, days: 37 });
  });

  it('gleiche Scheiben, mehr Wiederholungen: Fortschritt in Wdh.', () => {
    const s = [
      session('a', '2026-11-01', [pull(83, 15, [6])], { bodyweightKg: 83 }),
      session('b', '2026-12-08', [pull(81, 15, [8])], { bodyweightKg: 81 }),
    ];
    expect(trendOf(exerciseSeries(s, 'klimmzuege'), false)).toEqual({ metric: 'reps', delta: 2, days: 37 });
  });

  it('laufende Trainings und nicht abgehakte Sätze zählen nicht', () => {
    const s = [
      session('a', '2026-12-01', [ex('tbar', [set(40, 8), set(60, 8, 'work', false)])]),
      session('b', '2026-12-08', [ex('tbar', [set(80, 8)])], { status: 'active' }),
    ];
    const series = exerciseSeries(s, 'tbar');
    expect(series).toHaveLength(1);
    expect(series[0]!.maxLoad).toBe(40);
  });

  it('Pistol Squats (Zusatzgewicht ohne Körpergewicht): kein 1RM', () => {
    const e = ex('pistol', [set(0, 8), set(0, 7)], { loadType: 'added', perSide: true });
    expect(shows1RM(e)).toBe(false);
    const [p] = exerciseSeries([session('a', '2026-12-04', [e])], 'pistol');
    expect(p!.best1RM).toBeNull();
    expect(p!.topSet).toEqual({ weightKg: 0, reps: 8 });
  });
});

describe('Wirst du stärker?', () => {
  it('vergleicht mit dem Stand vor etwa 4 Wochen', () => {
    const s = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08'].map((d, i) =>
      session(d, d, [ex('tbar', [set(40 + i * 2.5, 8)])]),
    );
    const series = exerciseSeries(s, 'tbar');
    const t = trendOf(series, false)!;
    expect(t.metric).toBe('load');
    expect(t.days).toBe(28); // 10.11. → 08.12.
    expect(t.delta).toBe(10);
    expect(trendOf(series, true)!.metric).toBe('e1rm');
  });

  it('ein einziges Training: noch kein Trend', () => {
    expect(trendOf(exerciseSeries([session('a', '2026-12-08', [ex('tbar', [set(40, 8)])])], 'tbar'), true)).toBeNull();
  });

  it('ohne Gewicht: Wiederholungen', () => {
    const s = [
      session('a', '2026-12-01', [ex('pistol', [set(0, 6)], { loadType: 'added' })]),
      session('b', '2026-12-08', [ex('pistol', [set(0, 8)], { loadType: 'added' })]),
    ];
    expect(trendOf(exerciseSeries(s, 'pistol'), false)).toEqual({ metric: 'reps', delta: 2, days: 7 });
  });

  it('Übersicht: zuletzt trainierte zuerst, aktueller Name aus dem Katalog', () => {
    const s = [
      session('a', '2026-12-07', [ex('butterfly', [set(50, 8)], { muscles: ['Brust'] })]),
      session('b', '2026-12-08', [pull(81, 15, [8, 8, 7]), ex('tbar', [set(40, 8)])]),
    ];
    const o = exerciseOverview(s, new Map([['tbar', 'T-Bar-Rudern']]));
    expect(o.map((x) => x.exerciseId)).toEqual(['klimmzuege', 'tbar', 'butterfly']);
    expect(o[1]!.name).toBe('T-Bar-Rudern');
    expect(o[0]!.bestLoad).toBe(15); // nur Zusatzgewicht
  });

  it('500 Trainings: Übersicht bleibt schnell', () => {
    const many: Session[] = [];
    for (let i = 0; i < 500; i++) {
      const d = new Date(Date.UTC(2023, 0, 1) + i * 2 * 86_400_000).toISOString().slice(0, 10);
      many.push(session(`s${i}`, d, [pull(81, 10 + (i % 10), [8, 8, 7]), ex('tbar', [set(40, 8), set(40, 8), set(40, 8)])]));
    }
    const t0 = performance.now();
    const o = exerciseOverview(many, new Map());
    const t1 = performance.now();
    expect(o[0]!.count).toBe(500);
    expect(t1 - t0).toBeLessThan(200);
  });
});

describe('Sätze pro Muskelgruppe', () => {
  it('erster Muskel voll, weitere halb, Aufwärmsätze nicht', () => {
    const s = [
      session('a', '2026-12-15', [pull(81, 15, [8, 8, 7]), ex('bizeps', [set(30, 8), set(30, 8)], { muscles: ['Bizeps'] })]),
      session('b', '2026-12-08', [ex('tbar', [set(40, 8)])]),
    ];
    const m = muscleSetsForWeek(s, '2026-12-14');
    expect(m.get('Rücken')).toBe(3);
    expect(m.get('Bizeps')).toBe(3.5);
    expect(m.has('Brust')).toBe(false);
  });

  it('letzte Wochen', () => {
    expect(lastWeeks('2026-12-16', 3)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
  });
});

describe('Laufen', () => {
  it('fällige Läufe ohne optionale Dienstage, km aus eigenen Angaben', () => {
    const logs = [
      { runId: '2026-12-17', date: '2026-12-17', done: true, km: 5.2, durationSec: 2000, updatedAt: 1 },
      { runId: '2027-02-02', date: '2027-02-02', done: true, km: null, durationSec: null, updatedAt: 1 }, // optionaler Dienstag
    ];
    const r = runStats(logs, '2026-12-20');
    expect(r.due).toBe(2); // Do 17. und So 20.
    expect(r.doneOfDue).toBe(1);
    expect(r.optionalDone).toBe(1);
    expect(r.km).toBe(5.2 + 5);
    expect(r.next?.id).toBe('2026-12-20');
    expect(r.daysToRace).toBe(133);
  });

  it('Zielpace 1:45:00 ≈ 4:59/km', () => {
    expect(Math.floor(goalPaceSec('1:45:00'))).toBe(298);
  });
});
