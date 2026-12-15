import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { completeSet, updateSet } from '../domain/session';
import { applyMove } from '../domain/week';
import { exportAll, importAll, serializeExport } from './backup';
import { parseImport } from './importFile';
import type { AppDB } from './db';
import { TABLES } from './db';
import {
  addBodyweight,
  finishSession,
  getWeekPlan,
  loadWeek,
  mutateSession,
  saveWeekPlan,
  setRunDone,
  startSession,
  updateSettings,
} from './repo';
import { dropDb, freshDb } from './testing';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});
afterEach(async () => {
  await dropDb(db);
});

async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    const rows = await db.table(t).toArray();
    out[t] = rows;
  }
  return out;
}

async function fillWithData() {
  await addBodyweight(db, 81, '2026-12-01');
  await addBodyweight(db, 80.4, '2026-12-10');
  await updateSettings(db, { onboardingDone: true, theme: 'light' });
  const id = await startSession(db, { templateId: 'push', date: '2026-12-14', slotWeek: '2026-12-14', slotKey: 't:push', now: 1000 });
  await mutateSession(db, id, (s) => {
    let cur = s;
    for (const set of cur.exercises[1]!.sets) {
      cur = updateSet(cur, set.id, { weightKg: 22.5, reps: 7 });
      cur = completeSet(cur, set.id, 2000);
    }
    return cur;
  });
  await finishSession(db, id, 3000);
  // zweites, noch laufendes Training
  await startSession(db, { templateId: 'pull', date: '2026-12-15', slotWeek: '2026-12-14', slotKey: 't:pull', now: 4000 });
  const items = await loadWeek(db, '2026-12-14', '2026-12-14');
  await saveWeekPlan(db, applyMove(await getWeekPlan(db, '2026-12-14'), items, 't:legs', '2026-12-19', 'move'));
  await setRunDone(db, '2026-12-17', true, '2026-12-17', 5000);
  await db.exercises.update('dips', { note: 'Griff eng' });
}

describe('Sicherung', () => {
  it('Export → Daten löschen → Import stellt alles exakt wieder her', async () => {
    await fillWithData();
    const before = await snapshot();
    const text = serializeExport(await exportAll(db, 9999));

    await Promise.all(TABLES.map((t) => db.table(t).clear()));
    expect(await db.sessions.count()).toBe(0);

    const parsed = parseImport(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary.sessions).toBe(2);
    expect(parsed.summary.firstDate).toBe('2026-12-14');
    await importAll(db, parsed.file);

    // Einziger Unterschied: In der Datei steht schon der Zeitpunkt dieser Sicherung.
    const settings = before.settings as Array<Record<string, unknown>>;
    expect(await snapshot()).toEqual({ ...before, settings: settings.map((x) => ({ ...x, lastBackupAt: 9999 })) });
  });

  it('eine beschädigte Datei verändert nichts', async () => {
    await fillWithData();
    const before = await snapshot();
    const text = serializeExport(await exportAll(db));

    const broken = [
      text.slice(0, text.length / 2), // abgeschnitten
      '',
      'null',
      '{"app":"etwas-anderes"}',
      JSON.stringify({ ...JSON.parse(text), format: 99 }),
      text.replace('"2026-12-14"', '"14.12.2026"'), // falsches Datumsformat
      text.replace(/"reps": 7/, '"reps": "sieben"'),
    ];
    for (const b of broken) {
      const r = parseImport(b);
      expect(r.ok, b.slice(0, 40)).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(10);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('doppelte Einträge werden abgelehnt', async () => {
    await fillWithData();
    const file = await exportAll(db);
    file.data.sessions.push(file.data.sessions[0]!);
    const r = parseImport(JSON.stringify(file));
    expect(r.ok).toBe(false);
  });

  it('scheitert das Schreiben mittendrin, bleibt alles beim Alten', async () => {
    await fillWithData();
    const before = await snapshot();
    const file = await exportAll(db);
    // Ungültige Daten an der Prüfung vorbei: doppelter Schlüssel lässt bulkAdd scheitern
    const sabotaged = structuredClone(file);
    sabotaged.data.runLogs.push(sabotaged.data.runLogs[0]!);
    await expect(importAll(db, sabotaged)).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
});
