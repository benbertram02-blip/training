import type { ExportFile } from '../domain/schema';
import type { AppDB } from './db';
import { CURRENT_DB_VERSION, TABLES } from './db';

/**
 * Sicherung: alles in eine JSON-Datei, und zurück.
 * Import prüft zuerst ALLES und schreibt dann in einem einzigen Schritt.
 * Geht dabei etwas schief, bleibt die Datenbank unverändert.
 */

export type AllData = ExportFile['data'];

/** Alle Tabellen lesen (ohne eigene Transaktion, damit es auch in useLiveQuery geht). */
export async function readAll(db: AppDB): Promise<AllData> {
  const [settings, exercises, templates, sessions, bodyweights, weekPlans, runLogs] = await Promise.all([
    db.settings.toArray(),
    db.exercises.toArray(),
    db.templates.toArray(),
    db.sessions.toArray(),
    db.bodyweights.toArray(),
    db.weekPlans.toArray(),
    db.runLogs.toArray(),
  ]);
  return { settings, exercises, templates, sessions, bodyweights, weekPlans, runLogs };
}

/**
 * Sicherungsdatei bauen. Der Zeitpunkt der Sicherung steht schon in der Datei,
 * damit nach dem Einlesen nicht sofort wieder die Erinnerung kommt.
 */
export function makeExportFile(data: AllData, now: number): ExportFile {
  return {
    app: 'training-app',
    format: 1,
    exportedAt: new Date(now).toISOString(),
    dbVersion: CURRENT_DB_VERSION,
    data: { ...data, settings: data.settings.map((s) => ({ ...s, lastBackupAt: now })) },
  };
}

export async function exportAll(db: AppDB, now: number = Date.now()): Promise<ExportFile> {
  const data = await db.transaction('r', TABLES.map((t) => db.table(t)), () => readAll(db));
  return makeExportFile(data, now);
}

export function serializeExport(file: ExportFile): string {
  return JSON.stringify(file, null, 1);
}

/** Ersetzt alle Daten durch die Sicherung – alles oder nichts. */
export async function importAll(db: AppDB, file: ExportFile): Promise<void> {
  const d = file.data;
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    await Promise.all(TABLES.map((t) => db.table(t).clear()));
    await db.settings.bulkAdd(d.settings);
    await db.exercises.bulkAdd(d.exercises);
    await db.templates.bulkAdd(d.templates);
    await db.sessions.bulkAdd(d.sessions);
    await db.bodyweights.bulkAdd(d.bodyweights);
    await db.weekPlans.bulkAdd(d.weekPlans);
    await db.runLogs.bulkAdd(d.runLogs);
  });
}
