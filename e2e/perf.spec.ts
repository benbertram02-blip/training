import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { bigBackup } from './bigdata';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';

/**
 * 500 Trainings (gut drei Jahre) – bleibt die App flüssig?
 * Gemessen mit 4-fach gebremster CPU, ungefähr wie ein Mittelklasse-Handy.
 */
test('500 Trainings: Einlesen, Heute, Woche, Fortschritt, Verlauf, Training bleiben schnell', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = watchConsole(page);
  const file = info.outputPath('500-trainings.json');
  await writeFile(file, bigBackup(500, '2026-12-15'));

  await page.clock.setFixedTime(at('2026-12-15', '17:30'));
  await onboarding(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const times: Record<string, number> = {};
  type W = Window & { __t0?: number; __t1?: number | null };
  /**
   * Misst in der Seite selbst: vom Tipp (bzw. Seitenaufruf) bis der Text sichtbar ist,
   * geprüft bei jedem Bild (requestAnimationFrame).
   */
  const measure = async (name: string, action: () => Promise<unknown>, text: string, nav = false) => {
    if (!nav) await page.evaluate(() => ((window as W).__t0 = performance.now()));
    await action();
    await page.waitForFunction(
      (t) => {
        const w = window as W;
        if (document.body.textContent?.includes(t)) {
          w.__t1 ??= performance.now();
          return true;
        }
        return false;
      },
      text,
      { polling: 'raf', timeout: 15_000 },
    );
    times[name] = Math.round(await page.evaluate(() => ((window as W).__t1 ?? 0) - ((window as W).__t0 ?? 0)));
    await page.evaluate(() => {
      (window as W).__t1 = null;
    });
  };

  await page.goto('/#/mehr/sicherung');
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles(file);
  await measure(
    'Einlesen',
    () => page.getByRole('button', { name: 'Daten ersetzen' }).click(),
    'Sicherung eingelesen: 500 Trainings',
  );

  const tabs = page.getByRole('navigation', { name: 'Bereiche' });
  await measure('App-Start', () => page.goto('/'), 'Training starten', true);
  await page.waitForTimeout(1000); // wie ein Mensch: kurz schauen, bevor man woanders hintippt
  await expectNoHorizontalScroll(page);
  await measure('Woche', () => tabs.getByRole('button', { name: 'Woche' }).click(), 'Diese Woche');
  await measure(
    'Fortschritt',
    () => tabs.getByRole('button', { name: 'Fortschritt' }).click(),
    'Wirst du stärker?',
  );
  await expectNoHorizontalScroll(page);
  await measure(
    'Übung (Diagramm)',
    () => page.getByRole('button', { name: /^Weighted Klimmzüge/ }).click(),
    'Bestes Gesamt',
  );
  await expectNoHorizontalScroll(page);
  await measure('Verlauf', () => page.goto('/#/fortschritt/verlauf'), 'Alle Trainings (500)', true);
  await tabs.getByRole('button', { name: 'Heute' }).click();
  await measure(
    'Fortschritt (2. Mal)',
    () => tabs.getByRole('button', { name: 'Fortschritt' }).click(),
    'Wirst du stärker?',
  );
  await expectNoHorizontalScroll(page);

  await page.goto('/');
  await measure(
    'Training starten',
    () => page.getByRole('button', { name: 'Training starten' }).click(),
    'Weighted Klimmzüge',
  );
  // Vorausgefüllt mit dem letzten Dienstag
  await expect(page.getByLabel('Weighted Klimmzüge, Satz 1 Zusatzgewicht in kg')).not.toHaveValue('');
  await measure(
    'Satz abhaken',
    () => page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 abhaken' }).click(),
    '1/14 Sätze',
  );
  await measure(
    'Sicherung erstellen (Daten bereit)',
    () => page.goto('/#/mehr/sicherung'),
    'Sicherung erstellen',
    true,
  );

  console.log(`[${info.project.name}] Zeiten mit 4× gebremster CPU (ms):`, JSON.stringify(times));
  await info.attach('zeiten.json', { body: JSON.stringify(times, null, 2), contentType: 'application/json' });
  expect(times['Satz abhaken'], 'Abhaken muss sich sofort anfühlen').toBeLessThan(500);
  for (const [name, ms] of Object.entries(times)) {
    if (name === 'Einlesen') continue;
    expect(ms, name).toBeLessThan(2500);
  }
  expect(errors).toEqual([]);
});
