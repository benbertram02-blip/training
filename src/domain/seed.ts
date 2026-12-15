import type { Exercise, PlannedExercise, Settings, Template } from './types';

/** Startdaten aus dem Trainingsplan. Wird nur beim allerersten Start geschrieben. */

export const BASE_WEEK = '2000-01-03'; // ein Montag, "seit jeher"

const ex = (
  id: string,
  name: string,
  loadType: Exercise['loadType'],
  muscles: Exercise['muscles'],
  opts: { perSide?: boolean; countsBodyweight?: boolean } = {},
): Exercise => ({
  id,
  name,
  loadType,
  countsBodyweight: opts.countsBodyweight ?? false,
  perSide: opts.perSide ?? false,
  muscles,
  note: '',
});

export const SEED_EXERCISES: Exercise[] = [
  ex('schraegbank-multipresse', 'Schrägbankdrücken (Multipresse)', 'weight', ['Brust', 'Schultern']),
  ex('dips', 'Weighted Dips', 'added', ['Brust', 'Trizeps'], { countsBodyweight: true }),
  ex('butterfly', 'Butterfly (Pec Deck)', 'weight', ['Brust']),
  ex('seitheben-kabel', 'Seitheben am Kabel', 'weight', ['Schultern'], { perSide: true }),
  ex('trizeps-kabel-einarmig', 'Trizepsdrücken am Kabel, einarmig', 'weight', ['Trizeps'], { perSide: true }),
  ex('bankdruecken', 'Bankdrücken', 'weight', ['Brust', 'Trizeps']),
  ex('trizeps-ueberkopf-kabel', 'Trizepsstrecken über Kopf am Kabel', 'weight', ['Trizeps']),
  ex('klimmzuege', 'Weighted Klimmzüge', 'added', ['Rücken', 'Bizeps'], { countsBodyweight: true }),
  ex('tbar-rudern', 'T-Bar-Rudern', 'weight', ['Rücken']),
  ex('bizeps-maschine', 'Bizepscurls Maschine', 'weight', ['Bizeps']),
  ex('bizeps-kabel', 'Bizepscurls Kabel', 'weight', ['Bizeps']),
  ex('cable-crunch', 'Cable Crunch', 'weight', ['Bauch']),
  ex('bauchmaschine', 'Bauchmaschine', 'weight', ['Bauch']),
  ex('pistol-squats', 'Pistol Squats', 'added', ['Beine vorne'], { perSide: true }),
  ex('nordic-curls', 'Nordic Curls', 'added', ['Beine hinten']),
  ex('beinstrecker', 'Beinstrecker', 'weight', ['Beine vorne']),
  ex('tibialis-raises', 'Tibialis Raises', 'added', ['Schienbein']),
  ex('wadenheben', 'Wadenheben', 'weight', ['Waden']),
];

const pe = (
  templateId: string,
  exerciseId: string,
  sets: number,
  restSec: number,
  warmupSets = 0,
  alternatives: string[] = [],
): PlannedExercise => ({
  id: `${templateId}:${exerciseId}`,
  exerciseId,
  sets,
  warmupSets,
  repMin: 6,
  repMax: 8,
  restSec,
  stepKg: 2.5,
  alternatives,
});

export const SEED_TEMPLATES: Template[] = [
  {
    id: 'push',
    name: 'Brust / Schultern / Trizeps',
    shortName: 'Brust',
    kind: 'regular',
    schedule: [{ fromWeek: BASE_WEEK, weekday: 1 }],
    nearBonusHint: true,
    legs: false,
    order: 1,
    exercises: [
      pe('push', 'schraegbank-multipresse', 3, 150, 2, ['bankdruecken']),
      pe('push', 'dips', 3, 180, 1),
      pe('push', 'butterfly', 3, 90),
      pe('push', 'seitheben-kabel', 3, 75),
      pe('push', 'trizeps-kabel-einarmig', 3, 75, 0, ['trizeps-ueberkopf-kabel']),
    ],
  },
  {
    id: 'pull',
    name: 'Rücken / Bizeps / Bauch',
    shortName: 'Rücken',
    kind: 'regular',
    schedule: [{ fromWeek: BASE_WEEK, weekday: 2 }],
    nearBonusHint: true,
    legs: false,
    order: 2,
    exercises: [
      pe('pull', 'klimmzuege', 3, 180, 1),
      pe('pull', 'tbar-rudern', 3, 150, 1),
      pe('pull', 'bizeps-maschine', 3, 90),
      pe('pull', 'bizeps-kabel', 2, 75),
      pe('pull', 'cable-crunch', 3, 75, 0, ['bauchmaschine']),
    ],
  },
  {
    id: 'legs',
    name: 'Beine athletisch',
    shortName: 'Beine',
    kind: 'regular',
    schedule: [{ fromWeek: BASE_WEEK, weekday: 5 }],
    nearBonusHint: false,
    legs: true,
    order: 3,
    exercises: [
      pe('legs', 'pistol-squats', 3, 120, 1),
      pe('legs', 'nordic-curls', 3, 120),
      pe('legs', 'beinstrecker', 2, 90),
      pe('legs', 'tibialis-raises', 3, 60),
      pe('legs', 'wadenheben', 3, 75),
    ],
  },
  {
    id: 'bonus',
    name: 'Bonus: Dips & Klimmzüge',
    shortName: 'Bonus',
    kind: 'bonus',
    schedule: [],
    nearBonusHint: false,
    legs: false,
    order: 4,
    exercises: [pe('bonus', 'klimmzuege', 3, 180, 1), pe('bonus', 'dips', 3, 180, 1)],
  },
];

export function defaultSettings(now: number): Settings {
  return {
    id: 'app',
    theme: 'dark',
    progression: true,
    lastBackupAt: null,
    onboardingDone: false,
    createdAt: now,
  };
}
