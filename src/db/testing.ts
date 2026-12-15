import { AppDB } from './db';

let n = 0;

/** Frische Test-Datenbank mit eindeutigem Namen. */
export async function freshDb(): Promise<AppDB> {
  const db = new AppDB(`test-${Date.now()}-${++n}`);
  await db.open();
  return db;
}

export async function dropDb(db: AppDB): Promise<void> {
  db.close();
  await db.delete();
}
