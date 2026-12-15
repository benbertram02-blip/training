import { z } from 'zod';
import { isLocalDate } from '../lib/date';
import { MUSCLE_GROUPS } from './types';

/** Prüfregeln für importierte Dateien. Eine kaputte Datei darf nie Daten überschreiben. */

const localDate = z.string().refine(isLocalDate, 'Ungültiges Datum');
const weekday = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]);
const kg = z.number().min(-500).max(1000);
const ts = z.number().int().nonnegative();
const muscle = z.enum(MUSCLE_GROUPS);
const loadType = z.enum(['weight', 'added']);

export const settingsSchema = z.object({
  id: z.literal('app'),
  theme: z.enum(['dark', 'light']),
  progression: z.boolean(),
  lastBackupAt: ts.nullable(),
  onboardingDone: z.boolean(),
  createdAt: ts,
});

export const exerciseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  loadType,
  countsBodyweight: z.boolean(),
  perSide: z.boolean(),
  muscles: z.array(muscle),
  note: z.string().max(5000),
});

const plannedExerciseSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  sets: z.number().int().min(0).max(20),
  warmupSets: z.number().int().min(0).max(10),
  repMin: z.number().int().min(0).max(100),
  repMax: z.number().int().min(0).max(100),
  restSec: z.number().int().min(0).max(3600),
  stepKg: z.number().min(0).max(100),
  alternatives: z.array(z.string()),
});

export const templateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  shortName: z.string().max(50),
  kind: z.enum(['regular', 'bonus']),
  schedule: z.array(z.object({ fromWeek: localDate, weekday: weekday.nullable() })),
  exercises: z.array(plannedExerciseSchema),
  nearBonusHint: z.boolean(),
  legs: z.boolean(),
  order: z.number(),
});

const setSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['warmup', 'work']),
  weightKg: kg.nullable(),
  reps: z.number().int().min(0).max(1000).nullable(),
  done: z.boolean(),
  doneAt: ts.nullable(),
});

const sessionExerciseSchema = z.object({
  key: z.string().min(1),
  exerciseId: z.string().min(1),
  name: z.string(),
  loadType,
  countsBodyweight: z.boolean(),
  perSide: z.boolean(),
  muscles: z.array(muscle),
  target: z.object({
    sets: z.number().int().min(0),
    repMin: z.number().int().min(0),
    repMax: z.number().int().min(0),
    restSec: z.number().int().min(0),
    stepKg: z.number().min(0),
  }),
  alternatives: z.array(z.string()),
  skipped: z.boolean(),
  swappedFrom: z.string().nullable(),
  sets: z.array(setSchema),
});

export const sessionSchema = z.object({
  id: z.string().min(1),
  templateId: z.string(),
  name: z.string(),
  isBonus: z.boolean(),
  date: localDate,
  startedAt: ts,
  finishedAt: ts.nullable(),
  status: z.enum(['active', 'done']),
  bodyweightKg: kg.nullable(),
  slotWeek: localDate.nullable(),
  slotKey: z.string().nullable(),
  exercises: z.array(sessionExerciseSchema),
  exerciseIds: z.array(z.string()),
  restTimer: z.object({ endsAt: ts, durationSec: z.number().min(0), exerciseKey: z.string() }).nullable(),
  activeSetId: z.string().nullable(),
  note: z.string(),
});

export const bodyweightSchema = z.object({ id: z.string().min(1), date: localDate, kg: z.number().min(20).max(400) });

export const weekPlanSchema = z.object({
  weekStart: localDate,
  moves: z.record(z.string(), localDate),
  skipped: z.array(z.string()),
  extras: z
    .array(z.object({ key: z.string().regex(/^b:/), templateId: z.string().min(1), date: localDate }))
    .optional(),
});

export const runLogSchema = z.object({
  runId: z.string().min(1),
  date: localDate,
  done: z.boolean(),
  km: z.number().min(0).max(500).nullable(),
  durationSec: z.number().min(0).nullable(),
  updatedAt: ts,
});

export const exportFileSchema = z.object({
  app: z.literal('training-app'),
  format: z.literal(1),
  exportedAt: z.string(),
  dbVersion: z.number().int().positive(),
  data: z.object({
    settings: z.array(settingsSchema).max(1),
    exercises: z.array(exerciseSchema),
    templates: z.array(templateSchema),
    sessions: z.array(sessionSchema),
    bodyweights: z.array(bodyweightSchema),
    weekPlans: z.array(weekPlanSchema),
    runLogs: z.array(runLogSchema),
  }),
});

export type ExportFile = z.infer<typeof exportFileSchema>;
