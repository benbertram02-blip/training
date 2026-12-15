import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';
import { logPullLastWeek } from './history';

/** Alle Tabellen roh aus IndexedDB, sortiert – zum exakten Vergleichen. */
async function dumpDb(page: Page): Promise<Record<string, unknown[]>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown[]>>((resolve, reject) => {
        const req = indexedDB.open('training');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const names = [...db.objectStoreNames];
          const tx = db.transaction(names);
          const out: Record<string, unknown[]> = {};
          for (const n of names) {
            const r = tx.objectStore(n).getAll();
            r.onsuccess = () => {
              out[n] = r.result;
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      }),
  );
}

async function openBackup(page: Page) {
  await page.getByRole('navigation', { name: 'Bereiche' }).getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('button', { name: 'Sichern, einlesen, für Claude kopieren' }).click();
  await expect(page.getByRole('heading', { name: 'Datensicherung' })).toBeVisible();
}

test('Sicherung: Erinnerung, Export → alles löschen → Import, kaputte Datei ändert nichts', async ({ page, context }, info) => {
  const errors = watchConsole(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.setFixedTime(at('2026-12-08', '17:55'));
  await onboarding(page);
  await logPullLastWeek(page);

  // 14 Tage nach dem ersten Start ohne Sicherung: Erinnerung auf „Heute“
  await page.clock.setFixedTime(at('2026-12-22', '08:00'));
  await page.goto('/');
  await expect(page.getByText('Noch keine Sicherung')).toBeVisible();
  await page.getByRole('button', { name: 'Jetzt sichern' }).click();
  await expect(page.getByRole('heading', { name: 'Datensicherung' })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Sicherung erstellen (im Test als Download)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Sicherung erstellen' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('training-sicherung-2026-12-22.json');
  const backupPath = info.outputPath('sicherung.json');
  await download.saveAs(backupPath);
  await expect(page.getByText('Letzte Sicherung:')).toContainText('heute (22.12.2026)');

  // Für Claude kopieren
  await page.getByRole('button', { name: 'Für Claude kopieren' }).click();
  await expect(page.getByText('Kopiert – jetzt in einen Chat mit Claude einfügen')).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('Di 08.12.2026 · Rücken / Bizeps / Bauch');
  expect(clip).toContain('- Weighted Klimmzüge: Aufwärmen +0 kg × 6 | +15 kg × 8, 8, 7 (gesamt bis 96 kg mit Körpergewicht)');

  // Tabelle
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Als Tabelle exportieren' }).click()]);
  const csvText = await readFile((await csv.path())!, 'utf8');
  expect(csvText).toContain('Datum;Art;Einheit;Übung;Satz;Satzart;Gewicht kg');
  expect(csvText).toContain('08.12.2026;Kraft;Rücken / Bizeps / Bauch;T-Bar-Rudern;2;Arbeit;40;Gewicht;81;;8;;;');

  // Erinnerung ist weg
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Heute' })).toBeVisible();
  await expect(page.getByText('Noch keine Sicherung')).toHaveCount(0);

  const before = await dumpDb(page);
  expect(before.sessions).toHaveLength(1);

  // Alles löschen (wie ein neues Handy)
  await page.goto('/icons/icon-192.png');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.deleteDatabase('training');
        r.onsuccess = () => resolve();
        r.onerror = () => reject(r.error);
      }),
  );
  await onboarding(page, '90');
  expect((await dumpDb(page)).sessions).toHaveLength(0);

  // Einlesen: Vorschau, dann bestätigen
  await openBackup(page);
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles(backupPath);
  const sheet = page.getByRole('dialog', { name: 'Sicherung einlesen?' });
  await expect(sheet).toContainText('Sicherung vom 22.12.2026, 08:00 Uhr');
  await expect(sheet).toContainText('1 Trainings (08.12.2026 – 08.12.2026)');
  await expect(sheet).toContainText('Alle Daten auf diesem Gerät werden ersetzt (jetzt: 0 Trainings).');
  await sheet.getByRole('button', { name: 'Daten ersetzen' }).click();
  await expect(page.getByText('Sicherung eingelesen: 1 Trainings')).toBeVisible();

  // Alles exakt wieder da
  expect(await dumpDb(page)).toEqual(before);
  await page.goto('/#/mehr');
  await expect(page.getByText('81 kg', { exact: true })).toBeVisible();

  // Kaputte Dateien ändern nichts
  const good = await readFile(backupPath, 'utf8');
  const broken: Array<[string, string]> = [
    ['abgeschnitten.json', good.slice(0, Math.floor(good.length / 2))],
    ['fremd.json', '{"app":"etwas-anderes","data":{}}'],
    ['falsch.json', good.replace(/"reps": 8/, '"reps": "acht"')],
  ];
  await openBackup(page);
  for (const [name, content] of broken) {
    const p = info.outputPath(name);
    await writeFile(p, content);
    await page.getByLabel('Sicherungsdatei auswählen').setInputFiles(p);
    const err = page.getByRole('dialog', { name: 'Nicht eingelesen' });
    await expect(err).toContainText('Deine Daten wurden nicht verändert.');
    await err.getByRole('button', { name: 'OK' }).click();
    await expect(err).toHaveCount(0);
  }
  expect(await dumpDb(page)).toEqual(before);
  expect(errors).toEqual([]);
});
