import type { LocalDate, Weekday } from '../lib/date';

export type { LocalDate, Weekday };

export const MUSCLE_GROUPS = [
  'Brust',
  'Schultern',
  'Trizeps',
  'Rücken',
  'Bizeps',
  'Bauch',
  'Beine vorne',
  'Beine hinten',
  'Waden',
  'Schienbein',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/**
 * weight = normales Gewicht (Maschine, Kabel, Stange)
 * added  = Zusatzgewicht zum Körper (0 = nur Körpergewicht)
 */
export type LoadType = 'weight' | 'added';

/** Eine Übung im Katalog. Ihre ID verbindet den Verlauf über alle Einheiten. */
export interface Exercise {
  id: string;
  name: string;
  loadType: LoadType;
  /** Gesamtgewicht = Körpergewicht + Zusatz (Dips, Klimmzüge) */
  countsBodyweight: boolean;
  /** Gewicht gilt je Seite (einarmig, einbeinig) */
  perSide: boolean;
  muscles: MuscleGroup[];
  /** Dauerhafte Notiz, z. B. Sitzposition */
  note: string;
}

/** Eine Übung in einer Plan-Einheit. */
export interface PlannedExercise {
  id: string;
  exerciseId: string;
  sets: number;
  warmupSets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  stepKg: number;
  alternatives: string[];
}

/** Ab welcher Woche eine Einheit an welchem Wochentag liegt. */
export interface ScheduleEntry {
  fromWeek: LocalDate;
  weekday: Weekday | null;
}

export interface Template {
  id: string;
  name: string;
  shortName: string;
  kind: 'regular' | 'bonus';
  schedule: ScheduleEntry[];
  exercises: PlannedExercise[];
  /** Hinweis, wenn die Bonus-Einheit direkt daneben liegt (Brust, Rücken) */
  nearBonusHint: boolean;
  /** Beintraining: Hinweis, wenn direkt vor einem wichtigen Lauf */
  legs: boolean;
  order: number;
}

export type SetKind = 'warmup' | 'work';

export interface SetEntry {
  id: string;
  kind: SetKind;
  /** Bei "added": Zusatzgewicht. Bei "weight": Gewicht (ggf. je Seite). */
  weightKg: number | null;
  reps: number | null;
  done: boolean;
  doneAt: number | null;
}

/** Zielvorgabe, als Kopie im Training gespeichert (Planänderungen ändern alte Trainings nicht). */
export interface SessionTarget {
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  stepKg: number;
}

export interface SessionExercise {
  key: string;
  exerciseId: string;
  name: string;
  loadType: LoadType;
  countsBodyweight: boolean;
  perSide: boolean;
  muscles: MuscleGroup[];
  target: SessionTarget;
  alternatives: string[];
  skipped: boolean;
  /** Ursprünglich geplante Übung, falls heute getauscht */
  swappedFrom: string | null;
  sets: SetEntry[];
}

export interface RestTimer {
  /** Endzeitpunkt in ms – nie mitzählen, sonst stimmt es nach dem Sperren nicht. */
  endsAt: number;
  durationSec: number;
  exerciseKey: string;
}

export interface Session {
  id: string;
  templateId: string;
  name: string;
  isBonus: boolean;
  date: LocalDate;
  startedAt: number;
  finishedAt: number | null;
  status: 'active' | 'done';
  /** Körpergewicht, das an diesem Tag galt (bleibt fest). */
  bodyweightKg: number | null;
  /** Geplanter Termin, den dieses Training erfüllt */
  slotWeek: LocalDate | null;
  slotKey: string | null;
  exercises: SessionExercise[];
  /** Abgeleitet: für den Index "Trainings mit Übung X" */
  exerciseIds: string[];
  restTimer: RestTimer | null;
  /** Wo es nach dem Neustart weitergeht */
  activeSetId: string | null;
  note: string;
}

export interface BodyweightEntry {
  id: string;
  date: LocalDate;
  kg: number;
}

/** Änderungen nur für eine Woche. */
export interface WeekPlan {
  weekStart: LocalDate;
  /** slotKey → neues Datum */
  moves: Record<string, LocalDate>;
  /** bewusst ausgelassen */
  skipped: string[];
  /** Zusätzlich eingeplante Einheiten (Bonus), nur in dieser Woche. Fehlt in alten Daten. */
  extras?: PlannedExtra[];
}

export interface PlannedExtra {
  /** "b:<id>" */
  key: string;
  templateId: string;
  date: LocalDate;
}

/** Ein abgehakter Lauf. Getrennt vom Krafttraining (spätere Strava-Anbindung). */
export interface RunLog {
  runId: string;
  date: LocalDate;
  done: boolean;
  km: number | null;
  durationSec: number | null;
  updatedAt: number;
}

export interface Settings {
  id: 'app';
  theme: 'dark' | 'light';
  progression: boolean;
  lastBackupAt: number | null;
  onboardingDone: boolean;
  createdAt: number;
}
