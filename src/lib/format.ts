const kgFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const intFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

/** 62.5 → "62,5" */
export function formatKg(kg: number): string {
  return kgFormat.format(round2(kg));
}

/** Zusatzgewicht: 20 → "+20", 0 → "+0" */
export function formatAdded(kg: number): string {
  return `${kg < 0 ? '−' : '+'}${formatKg(Math.abs(kg))}`;
}

export function formatNumber(n: number): string {
  return intFormat.format(Math.round(n));
}

export function formatOneDecimal(n: number): string {
  return oneDecimal.format(n);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Liest eine Kommazahl, wie sie Menschen tippen: "62,5", "62.5", " 60 ".
 * Gibt null zurück, wenn nichts Sinnvolles drinsteht.
 */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(/\s+/g, '').replace(',', '.');
  if (s === '' || s === '.' || s === '-') return null;
  if (!/^-?\d*\.?\d*$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? round2(n) : null;
}

export function parseIntSafe(input: string): number | null {
  const s = input.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** Wert für ein Eingabefeld: 62.5 → "62,5", null → "" */
export function toInputValue(n: number | null): string {
  return n === null ? '' : formatKg(n).replace(/\./g, '');
}

/** "52:30" → 3150, "1:45:00" → 6300, "45" → 2700 (Minuten). Sonst null. */
export function parseDurationInput(input: string): number | null {
  const s = input.trim();
  if (s === '') return null;
  if (/^\d+$/.test(s)) return Number(s) * 60;
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec > 59 || (m[1] && min > 59)) return null;
  return h * 3600 + min * 60 + sec;
}

/** Pace "6:45" aus Sekunden pro km */
export function formatPace(secPerKm: number): string {
  const t = Math.round(secPerKm); // erst runden, sonst entsteht "4:60"
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
