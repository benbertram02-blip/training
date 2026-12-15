import { expect, type Page } from '@playwright/test';
import { at, logExercise } from './helpers';

/** Montag 14.12.: Brust-Training über die Oberfläche eintragen. */
export async function logPushMonday(page: Page) {
  await page.clock.setFixedTime(at('2026-12-14', '18:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Training starten' }).click();
  await logExercise(page, 'Schrägbankdrücken (Multipresse)', {
    warm: [
      [30, 10],
      [45, 5],
    ],
    work: [
      [57.5, 8],
      [57.5, 7],
      [57.5, 7],
    ],
  });
  await logExercise(page, 'Weighted Dips', { warm: [[0, 6]], work: [[20, 8], [20, 8], [20, 7]] });
  await logExercise(page, 'Butterfly (Pec Deck)', { work: [[50, 8], [50, 8], [50, 8]] });
  await logExercise(page, 'Seitheben am Kabel', { work: [[7.5, 8], [7.5, 8], [7.5, 7]] });
  await logExercise(page, 'Trizepsdrücken am Kabel, einarmig', { work: [[12.5, 8], [12.5, 8], [12.5, 8]] });
  await finish(page, at('2026-12-14', '19:06'), 15);
}

/** Dienstag 08.12.: Rücken-Training (Vorwoche). */
export async function logPullLastWeek(page: Page) {
  await page.clock.setFixedTime(at('2026-12-08', '18:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Training starten' }).click();
  await logExercise(page, 'Weighted Klimmzüge', { warm: [[0, 6]], work: [[15, 8], [15, 8], [15, 7]] });
  await logExercise(page, 'T-Bar-Rudern', { warm: [[20, 10]], work: [[40, 8], [40, 8], [40, 8]] });
  await logExercise(page, 'Bizepscurls Maschine', { work: [[30, 8], [30, 7], [30, 7]] });
  await logExercise(page, 'Bizepscurls Kabel', { work: [[15, 8], [15, 8]] });
  await logExercise(page, 'Cable Crunch', { work: [[35, 8], [35, 8], [35, 8]] });
  await finish(page, at('2026-12-08', '18:58'), 14);
}

export async function finish(page: Page, when: Date, workSets?: number) {
  await page.clock.setFixedTime(when);
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.getByRole('button', { name: 'Beenden und speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Training gespeichert' })).toBeVisible();
  if (workSets !== undefined) {
    // Jeder abgehakte Arbeitssatz muss gespeichert sein.
    await expect(page.getByText('Arbeitssätze', { exact: true }).locator('..')).toContainText(String(workSets));
  }
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Heute' })).toBeVisible();
}

/** Anzahl gespeicherter Trainings direkt aus IndexedDB. */
export async function countSessions(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('training');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const c = db.transaction('sessions').objectStore('sessions').count();
          c.onsuccess = () => {
            resolve(c.result);
            db.close();
          };
        };
      }),
  );
}
