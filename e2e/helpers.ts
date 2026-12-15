import { expect, type Page } from '@playwright/test';

/** Fester Zeitpunkt in deutscher Zeit, z. B. at('2026-12-15', '18:00'). */
export function at(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+01:00`);
}

/** Sammelt Konsolenfehler; am Ende muss die Liste leer sein. */
export function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

export async function onboarding(page: Page, kg = '81') {
  await page.goto('/');
  await page.getByLabel('Dein Körpergewicht heute').fill(kg);
  await page.getByRole('button', { name: 'Los geht’s' }).click();
  await expect(page.getByRole('heading', { name: 'Heute' })).toBeVisible();
}

/** Kein seitliches Scrollen. */
export async function expectNoHorizontalScroll(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.scrollingElement!.scrollWidth,
    cw: document.scrollingElement!.clientWidth,
  }));
  expect(sw, 'Seite ist breiter als der Bildschirm').toBeLessThanOrEqual(cw);
}

export interface SetPlan {
  warm?: [number, number][];
  work: [number, number][];
}

/**
 * Eine Übung über die Oberfläche eintragen: Werte tippen, abhaken.
 * Nutzt das, was ein Mensch auch tun würde.
 */
export async function logExercise(page: Page, name: string, plan: SetPlan) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fill = async (label: string, w: number, r: number) => {
    const weight = page.getByLabel(new RegExp(`^${esc}, ${label} (Zusatzgewicht|Gewicht) in kg$`));
    await weight.fill(String(w).replace('.', ','));
    await page.getByLabel(`${name}, ${label} Wiederholungen`).fill(String(r));
    await page.getByRole('button', { name: `${name}, ${label} abhaken` }).click();
    // Wie ein Mensch: erst weiter, wenn das Häkchen sichtbar gesetzt ist.
    await expect(page.getByRole('button', { name: `${name}, ${label} erledigt – Häkchen entfernen` })).toBeVisible();
  };
  for (const [i, [w, r]] of (plan.warm ?? []).entries()) {
    // Aufwärmsätze tragen alle dasselbe Etikett; immer den ersten offenen nehmen.
    const weight = page.getByLabel(new RegExp(`^${esc}, Aufwärmsatz (Zusatzgewicht|Gewicht) in kg$`)).nth(i);
    await weight.fill(String(w).replace('.', ','));
    await page.getByLabel(`${name}, Aufwärmsatz Wiederholungen`).nth(i).fill(String(r));
    // Erledigte Sätze heißen danach anders – der erste offene ist der gerade gefüllte.
    await page.getByRole('button', { name: `${name}, Aufwärmsatz abhaken` }).first().click();
    await expect(page.getByRole('button', { name: `${name}, Aufwärmsatz erledigt – Häkchen entfernen` })).toHaveCount(i + 1);
  }
  for (const [i, [w, r]] of plan.work.entries()) {
    await fill(`Satz ${i + 1}`, w, r);
  }
}
