import type { LocalDate } from '../lib/date';
import { formatKg, round2 } from '../lib/format';
import type { BodyweightEntry, SessionExercise } from './types';

type LoadInfo = Pick<SessionExercise, 'loadType' | 'countsBodyweight'>;

/** Körpergewicht, das an einem Tag galt: letzter Eintrag am oder vor dem Tag. */
export function bodyweightAt(entries: readonly BodyweightEntry[], date: LocalDate): number | null {
  let best: BodyweightEntry | null = null;
  for (const e of entries) {
    if (e.date <= date && (!best || e.date > best.date || (e.date === best.date && e.id > best.id))) best = e;
  }
  if (best) return best.kg;
  // Vor dem ersten Eintrag: frühesten Wert nehmen (besser als nichts).
  let first: BodyweightEntry | null = null;
  for (const e of entries) if (!first || e.date < first.date) first = e;
  return first ? first.kg : null;
}

/**
 * Gewicht, mit dem gerechnet wird. Bei Dips und Klimmzügen
 * Körpergewicht + Zusatz, sonst das eingetragene Gewicht.
 */
export function effectiveLoad(ex: LoadInfo, weightKg: number, bodyweightKg: number | null): number | null {
  if (ex.loadType === 'added' && ex.countsBodyweight) {
    return bodyweightKg === null ? null : round2(bodyweightKg + weightKg);
  }
  return weightKg;
}

/** "81 + 20 = 101 kg" */
export function totalLoadLabel(weightKg: number, bodyweightKg: number | null): string {
  if (bodyweightKg === null) return `Körpergewicht + ${formatKg(weightKg)} kg`;
  return `${formatKg(bodyweightKg)} + ${formatKg(weightKg)} = ${formatKg(round2(bodyweightKg + weightKg))} kg`;
}

/** Geschätztes 1RM nach Epley: Gewicht × (1 + Wdh./30). Nur eine Schätzung. */
export function epley1RM(loadKg: number, reps: number): number | null {
  if (!(reps > 0) || !(loadKg > 0)) return null;
  return round2(loadKg * (1 + reps / 30));
}
