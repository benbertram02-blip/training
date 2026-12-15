import { exportFileSchema, type ExportFile } from '../domain/schema';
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

export interface ImportSummary {
  exportedAt: string;
  sessions: number;
  exercises: number;
  templates: number;
  bodyweights: number;
  runLogs: number;
  firstDate: string | null;
  lastDate: string | null;
}

export type ParseResult = { ok: true; file: ExportFile; summary: ImportSummary } | { ok: false; error: string };

function duplicates(ids: string[]): string | null {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) return id;
    seen.add(id);
  }
  return null;
}

/** Datei prüfen, ohne irgendetwas zu speichern. */
export function parseImport(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Die Datei ist beschädigt oder keine JSON-Datei.' };
  }
  if (typeof raw !== 'object' || raw === null || (raw as { app?: unknown }).app !== 'training-app') {
    return { ok: false, error: 'Das ist keine Sicherung dieser App.' };
  }
  const fmt = (raw as { format?: unknown }).format;
  if (typeof fmt === 'number' && fmt > 1) {
    return { ok: false, error: 'Diese Sicherung stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.' };
  }
  const parsed = exportFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue ? issue.path.join(' › ') : '';
    return { ok: false, error: `Die Sicherung ist unvollständig oder beschädigt${where ? ` (bei ${where})` : ''}.` };
  }
  const file = parsed.data;
  if ((file.dbVersion ?? 1) > CURRENT_DB_VERSION) {
    return { ok: false, error: 'Diese Sicherung stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.' };
  }
  const d = file.data;
  const dup =
    duplicates(d.sessions.map((s) => s.id)) ??
    duplicates(d.exercises.map((e) => e.id)) ??
    duplicates(d.templates.map((t) => t.id)) ??
    duplicates(d.bodyweights.map((b) => b.id)) ??
    duplicates(d.weekPlans.map((w) => w.weekStart)) ??
    duplicates(d.runLogs.map((r) => r.runId));
  if (dup) return { ok: false, error: 'Die Sicherung enthält doppelte Einträge und wird nicht eingelesen.' };
  if (d.sessions.filter((s) => s.status === 'active').length > 1) {
    return { ok: false, error: 'Die Sicherung enthält mehrere laufende Trainings und wird nicht eingelesen.' };
  }
  const dates = d.sessions.map((s) => s.date).sort();
  return {
    ok: true,
    file,
    summary: {
      exportedAt: file.exportedAt,
      sessions: d.sessions.length,
      exercises: d.exercises.length,
      templates: d.templates.length,
      bodyweights: d.bodyweights.length,
      runLogs: d.runLogs.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
    },
  };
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
