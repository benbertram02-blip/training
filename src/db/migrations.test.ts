import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDB, CURRENT_DB_VERSION, SCHEMA_V1, TABLES } from './db';

/**
 * Datenbank-Updates dürfen nie Daten löschen.
 * Für jede neue Schema-Version: hier eine "alte" Datenbank anlegen,
 * mit der aktuellen App öffnen und prüfen, dass alles noch da ist.
 */

async function createOldDb(name: string, version: number, schema: Record<string, string>, fill: (db: Dexie) => Promise<void>) {
  const old = new Dexie(name);
  old.version(version).stores(schema);
  await old.open();
  await fill(old);
  old.close();
}

describe('Migrationen', () => {
  it('aktuelle Version ist 1', () => {
    expect(CURRENT_DB_VERSION).toBe(1);
  });

  it('v1-Daten bleiben beim Öffnen erhalten, Startdaten überschreiben nichts', async () => {
    const name = `mig-${Date.now()}`;
    await createOldDb(name, 1, SCHEMA_V1, async (old) => {
      await old.table('settings').add({ id: 'app', theme: 'light', progression: false, lastBackupAt: 5, onboardingDone: true, createdAt: 1 });
      await old.table('exercises').add({ id: 'eigene', name: 'Eigene Übung', loadType: 'weight', countsBodyweight: false, perSide: false, muscles: [], note: '' });
      await old.table('sessions').add({ id: 'alt', date: '2026-01-01', status: 'done', slotWeek: null, exerciseIds: ['eigene'] });
    });

    const db = new AppDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);
    expect(await db.settings.get('app')).toMatchObject({ theme: 'light', progression: false, onboardingDone: true });
    expect(await db.exercises.count()).toBe(1); // Startdaten nur bei neuer Datenbank
    expect(await db.sessions.get('alt')).toBeTruthy();
    expect(db.tables.map((t) => t.name).sort()).toEqual([...TABLES].sort());
    db.close();
    await db.delete();
  });

  it('jede Tabelle der aktuellen Version existiert auch in v1 (nie Tabellen entfernen)', () => {
    for (const t of Object.keys(SCHEMA_V1)) expect(TABLES).toContain(t);
  });
});
