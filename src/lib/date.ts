/**
 * Lokale Kalendertage. Ein Tag ist immer ein String "JJJJ-MM-TT" in der
 * Zeitzone des Handys – nie UTC. So landet ein Training um 00:30 Uhr am neuen
 * Tag, und die Zeitumstellung verschiebt keine Tage.
 */
export type LocalDate = string;

/** 1 = Montag … 7 = Sonntag */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalDate(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayLocal(now: number = Date.now()): LocalDate {
  return toLocalDate(new Date(now));
}

function parts(d: LocalDate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`Ungültiges Datum: ${d}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function isLocalDate(d: unknown): d is LocalDate {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = parts(d);
  const dt = new Date(y, m - 1, day, 12);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === day;
}

/** Mittags, damit Zeitumstellungen nie den Tag wechseln. */
export function parseLocal(d: LocalDate): Date {
  const [y, m, day] = parts(d);
  return new Date(y, m - 1, day, 12, 0, 0, 0);
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const dt = parseLocal(d);
  dt.setDate(dt.getDate() + n);
  return toLocalDate(dt);
}

/** Tage von a bis b (b − a), unabhängig von Sommer-/Winterzeit. */
export function diffDays(a: LocalDate, b: LocalDate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function weekdayOf(d: LocalDate): Weekday {
  const js = parseLocal(d).getDay(); // 0 = So
  return (js === 0 ? 7 : js) as Weekday;
}

/** Montag der Woche, in der d liegt. */
export function weekStartOf(d: LocalDate): LocalDate {
  return addDays(d, 1 - weekdayOf(d));
}

export function dateInWeek(weekStart: LocalDate, weekday: Weekday): LocalDate {
  return addDays(weekStart, weekday - 1);
}

export function weekDates(weekStart: LocalDate): LocalDate[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(weekStart, i));
}

/** Kalenderwoche nach ISO 8601 (Woche mit dem ersten Donnerstag ist KW 1). */
export function isoWeek(d: LocalDate): number {
  const thursday = addDays(weekStartOf(d), 3);
  const year = Number(thursday.slice(0, 4));
  return Math.floor(diffDays(`${year}-01-01`, thursday) / 7) + 1;
}

/** "14.12.–20.12.2026" */
export function formatWeekRange(weekStart: LocalDate): string {
  return `${formatDateShort(weekStart)}–${formatDate(addDays(weekStart, 6))}`;
}

export const WEEKDAY_SHORT = ['', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
export const WEEKDAY_LONG = ['', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as const;

/** TT.MM.JJJJ */
export function formatDate(d: LocalDate): string {
  const [y, m, day] = parts(d);
  return `${pad(day)}.${pad(m)}.${y}`;
}

/** TT.MM. */
export function formatDateShort(d: LocalDate): string {
  const [, m, day] = parts(d);
  return `${pad(day)}.${pad(m)}.`;
}

export function formatDateLong(d: LocalDate): string {
  return `${WEEKDAY_LONG[weekdayOf(d)]}, ${formatDate(d)}`;
}

export function dayOfMonth(d: LocalDate): number {
  return parts(d)[2];
}

/** Dauer als "1:05:09" oder "5:09". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Uhrzeit HH:MM in lokaler Zeit. */
export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
