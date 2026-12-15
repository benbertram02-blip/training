import Dexie, { type Table } from 'dexie';
import { defaultSettings, SEED_EXERCISES, SEED_TEMPLATES } from '../domain/seed';
import type { BodyweightEntry, Exercise, RunLog, Session, Settings, Template, WeekPlan } from '../domain/types';

export const DB_NAME = 'training';

/**
 * Datenbank-Schema.
 *
 * REGELN (siehe CLAUDE.md):
 * – Eine veröffentlichte Version wird NIE geändert. Änderungen = neue Version.
 * – Nie eine Tabelle entfernen oder auf null setzen: Dexie löscht sie sonst mit allen Daten.
 * – Jede Datenumwandlung kommt in .upgrade() und bekommt einen Test in migrations.test.ts.
 */
export const SCHEMA_V1 = {
  settings: 'id',
  exercises: 'id',
  templates: 'id',
  sessions: 'id, date, status, slotWeek, *exerciseIds',
  bodyweights: 'id, date',
  weekPlans: 'weekStart',
  runLogs: 'runId, date',
} as const;

export const CURRENT_DB_VERSION = 1;

export class AppDB extends Dexie {
  declare settings: Table<Settings, string>;
  declare exercises: Table<Exercise, string>;
  declare templates: Table<Template, string>;
  declare sessions: Table<Session, string>;
  declare bodyweights: Table<BodyweightEntry, string>;
  declare weekPlans: Table<WeekPlan, string>;
  declare runLogs: Table<RunLog, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);

    // Nur beim allerersten Anlegen: Startplan eintragen.
    this.on('populate', (tx) => {
      void tx.table('settings').add(defaultSettings(Date.now()));
      void tx.table('exercises').bulkAdd(SEED_EXERCISES);
      void tx.table('templates').bulkAdd(SEED_TEMPLATES);
    });
  }
}

export const TABLES = ['settings', 'exercises', 'templates', 'sessions', 'bodyweights', 'weekPlans', 'runLogs'] as const;
export type TableName = (typeof TABLES)[number];
