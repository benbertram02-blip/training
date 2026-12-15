import { expect, test } from '@playwright/test';
import { at, onboarding, watchConsole } from './helpers';

test('Flugmodus: App startet und speichert ohne Internet, auch selten genutzte Seiten', async ({ page, context }) => {
  const errors = watchConsole(page);
  await page.clock.setFixedTime(at('2026-12-15', '18:00'));
  await page.goto('/');
  // Schon vor der Begrüßung wird die App für offline gespeichert
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await onboarding(page);

  // Warten, bis die App komplett auf dem Gerät gespeichert ist
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Heute' })).toBeVisible();

  // Seiten, die erst bei Bedarf geladen werden
  const tabs = page.getByRole('navigation', { name: 'Bereiche' });
  await tabs.getByRole('button', { name: 'Fortschritt' }).click();
  await expect(page.getByText('Wirst du stärker?')).toBeVisible();
  await tabs.getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('button', { name: 'Sichern, einlesen, für Claude kopieren' }).click();
  await expect(page.getByRole('heading', { name: 'Datensicherung' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Plan bearbeiten' }).click();
  await expect(page.getByRole('heading', { name: 'Plan bearbeiten' })).toBeVisible();

  // Training starten und einen Satz abhaken – ohne Netz
  await tabs.getByRole('button', { name: 'Heute' }).click();
  await page.getByRole('button', { name: 'Training starten' }).click();
  await page.getByLabel('Weighted Klimmzüge, Satz 1 Zusatzgewicht in kg').fill('10');
  await page.getByLabel('Weighted Klimmzüge, Satz 1 Wiederholungen').fill('8');
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();

  // Neustart ohne Netz: alles noch da
  await page.reload();
  await expect(page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();
  await context.setOffline(false);
  expect(errors).toEqual([]);
});
