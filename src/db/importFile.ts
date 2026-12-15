import { exportFileSchema, type ExportFile } from '../domain/schema';
import { CURRENT_DB_VERSION } from './db';

/** Sicherungsdatei prüfen, bevor irgendetwas gespeichert wird (zod wird nur hier gebraucht). */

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
