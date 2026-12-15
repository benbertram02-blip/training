import { addDays, type LocalDate } from '../lib/date';
import { formatOneDecimal } from '../lib/format';

/**
 * Laufplan bis zum Halbmarathon. Läufe werden mit Strava aufgezeichnet; hier
 * steht nur, was ansteht. Die ID eines Laufs ist sein ursprüngliches Datum –
 * so bleibt eine spätere Strava-Zuordnung möglich.
 */

export const RACE_DATE: LocalDate = '2027-05-02';
export const RACE_NAME = 'Halbmarathon';
export const RACE_GOAL = '1:45:00';

export type RunKind = 'easy' | 'intervals' | 'tempo' | 'progression' | 'test' | 'race';

export interface PlannedRun {
  id: string;
  date: LocalDate;
  weekday: 2 | 4 | 7;
  km: number;
  kind: RunKind;
  /** Kurzbeschreibung, z. B. "3 × 8 min Tempo" */
  content: string;
  /** Dienstagsläufe sind locker und optional */
  optional: boolean;
  /** Do/So: wichtig für den Hinweis "Beine direkt davor" */
  key: boolean;
  lightWeek: boolean;
}

type Row = [weekStart: LocalDate, tue: number | null, thu: number, thuContent: string, sun: number, sunContent: string];

const ROWS: Row[] = [
  ['2026-12-14', null, 5, 'locker', 6, 'locker'],
  ['2026-12-21', null, 5, 'locker', 7, 'locker'],
  ['2026-12-28', null, 5, 'locker', 8, 'locker'],
  ['2027-01-04', null, 6, '4 × 3 min zügig', 9, 'locker'],
  ['2027-01-11', null, 5, 'locker (leichte Woche)', 7, 'locker'],
  ['2027-01-18', null, 6, '5 × 3 min zügig', 10, 'locker'],
  ['2027-01-25', null, 7, '5 × 3 min zügig', 11, 'locker'],
  ['2027-02-01', 5, 7, '3 × 8 min Tempo', 12, 'locker'],
  ['2027-02-08', 5, 8, '3 × 8 min Tempo', 13, 'locker'],
  ['2027-02-15', 5, 6, 'locker (leichte Woche)', 10, 'locker'],
  ['2027-02-22', 6, 8, '3 × 8 min Tempo', 14, 'locker'],
  ['2027-03-01', 6, 8, '3 × 10 min Tempo', 15, 'letzte 3 km 5:00–5:10/km'],
  ['2027-03-08', 6, 9, '3 × 10 min Tempo', 16, 'locker'],
  ['2027-03-15', 5, 7, 'locker (leichte Woche)', 11, 'locker'],
  ['2027-03-22', 5, 6, 'locker', 10, '10-km-Test, Ziel höchstens 48:00'],
  ['2027-03-29', 6, 9, '3 × 10 min Tempo', 17, 'letzte 5 km 5:00–5:10/km'],
  ['2027-04-05', 7, 10, '3 × 10 min Tempo', 18, 'locker'],
  ['2027-04-12', 7, 9, '3 × 10 min Tempo', 19, 'letzte 6 km 5:00–5:10/km'],
  ['2027-04-19', 5, 7, 'locker (leichte Woche)', 12, 'locker'],
  ['2027-04-26', 5, 4, 'locker', 21.1, 'Halbmarathon, Ziel 1:45:00'],
];

function kindOf(content: string): RunKind {
  if (content.startsWith('Halbmarathon')) return 'race';
  if (content.startsWith('10-km-Test')) return 'test';
  if (content.startsWith('letzte')) return 'progression';
  if (content.includes('Tempo')) return 'tempo';
  if (content.includes('zügig')) return 'intervals';
  return 'easy';
}

function build(): PlannedRun[] {
  const runs: PlannedRun[] = [];
  for (const [weekStart, tue, thu, thuContent, sun, sunContent] of ROWS) {
    const lightWeek = thuContent.includes('leichte Woche');
    const make = (offset: number, weekday: 2 | 4 | 7, km: number, content: string): PlannedRun => {
      const date = addDays(weekStart, offset);
      return {
        id: date,
        date,
        weekday,
        km,
        kind: kindOf(content),
        content: content.replace(' (leichte Woche)', ''),
        optional: weekday === 2,
        key: weekday !== 2,
        lightWeek,
      };
    };
    if (tue !== null) runs.push(make(1, 2, tue, 'locker'));
    runs.push(make(3, 4, thu, thuContent));
    runs.push(make(6, 7, sun, sunContent));
  }
  return runs;
}

export const RUN_PLAN: readonly PlannedRun[] = build();

const byId = new Map(RUN_PLAN.map((r) => [r.id, r]));

export function runById(id: string): PlannedRun | undefined {
  return byId.get(id);
}

/** Läufe, deren ursprüngliches Datum in der Woche liegt. */
export function runsInWeek(weekStart: LocalDate): PlannedRun[] {
  const end = addDays(weekStart, 6);
  return RUN_PLAN.filter((r) => r.date >= weekStart && r.date <= end);
}

export function runTitle(run: PlannedRun): string {
  const km = `${formatOneDecimal(run.km)} km`;
  if (run.kind === 'race') return `${km} · Halbmarathon`;
  if (run.kind === 'test') return `${km} · 10-km-Test`;
  if (run.kind === 'easy') return `${km} locker`;
  return `${km} · ${run.content}`;
}

/** Tempo-Hinweis in einfachen Worten. */
export function runHint(run: PlannedRun): string {
  switch (run.kind) {
    case 'easy':
      return `Locker 6:45–7:15/km, Puls meist unter 155.${run.optional ? ' Optional.' : ''}`;
    case 'intervals':
      return 'Zügig 5:00–5:15/km, dazwischen 2 min traben. Rest locker.';
    case 'tempo':
      return 'Tempo 5:00–5:10/km, dazwischen 2 min traben. Rest locker.';
    case 'progression':
      return `${run.content}, davor locker 6:45–7:15/km.`;
    case 'test':
      return 'Ziel höchstens 48:00. Gut einlaufen.';
    case 'race':
      return `Ziel ${RACE_GOAL} – das sind etwa 4:59/km. Viel Erfolg!`;
  }
}
