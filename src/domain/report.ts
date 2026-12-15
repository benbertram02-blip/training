import {
  addDays,
  todayLocal,
  diffDays,
  formatDate,
  formatDuration,
  parseLocal,
  WEEKDAY_SHORT,
  weekdayOf,
  type LocalDate,
} from '../lib/date';
import { formatKg, formatOneDecimal, formatPace } from '../lib/format';
import { bodyweightAt, effectiveLoad } from './load';
import { RACE_DATE, RACE_GOAL, RUN_PLAN, runById, runTitle } from './runPlan';
import type { BodyweightEntry, RunLog, Session, SessionExercise, SetEntry } from './types';

/** Texte und Tabellen für Export und „Für Claude kopieren“. */

const dayLabel = (d: LocalDate) => `${WEEKDAY_SHORT[weekdayOf(d)]} ${formatDate(d)}`;

function weightText(ex: Pick<SessionExercise, 'loadType'>, kg: number): string {
  return ex.loadType === 'added' ? `+${formatKg(kg)} kg` : `${formatKg(kg)} kg`;
}

/** "40 kg × 8, 8, 8" – gleiche Gewichte hintereinander zusammengefasst. */
export function setsText(ex: SessionExercise, sets: SetEntry[]): string {
  const groups: Array<{ w: number; reps: number[] }> = [];
  for (const s of sets) {
    if (s.weightKg === null || s.reps === null) continue;
    const last = groups[groups.length - 1];
    if (last && last.w === s.weightKg) last.reps.push(s.reps);
    else groups.push({ w: s.weightKg, reps: [s.reps] });
  }
  return groups.map((g) => `${weightText(ex, g.w)} × ${g.reps.join(', ')}`).join(' | ');
}

function exerciseLine(ex: SessionExercise, bodyweightKg: number | null): string {
  if (ex.skipped) return `- ${ex.name}: ausgelassen`;
  const done = ex.sets.filter((s) => s.done);
  const warm = done.filter((s) => s.kind === 'warmup');
  const work = done.filter((s) => s.kind === 'work');
  if (done.length === 0) return `- ${ex.name}: kein Satz`;
  const parts: string[] = [];
  if (warm.length) parts.push(`Aufwärmen ${setsText(ex, warm)}`);
  if (work.length) parts.push(setsText(ex, work));
  let extra = '';
  if (ex.countsBodyweight && work.length) {
    const maxW = Math.max(...work.map((s) => s.weightKg ?? 0));
    const total = effectiveLoad(ex, maxW, bodyweightKg);
    if (total !== null) extra = ` (gesamt bis ${formatKg(total)} kg mit Körpergewicht)`;
  }
  const side = ex.perSide ? ' [je Seite]' : '';
  const swapped = ex.swappedFrom ? ' [heute getauscht]' : '';
  return `- ${ex.name}${side}${swapped}: ${parts.join(' | ')}${extra}`;
}

export interface ClaudeInput {
  today: LocalDate;
  sessions: readonly Session[];
  runLogs: readonly RunLog[];
  bodyweights: readonly BodyweightEntry[];
  days?: number;
}

/** Die letzten 4 Wochen als deutscher Text – zum Einfügen in einen Chat mit Claude. */
export function claudeText({ today, sessions, runLogs, bodyweights, days = 28 }: ClaudeInput): string {
  const from = addDays(today, -(days - 1));
  const lines: string[] = [];
  lines.push(`Meine Trainingsdaten der letzten ${Math.round(days / 7)} Wochen (${formatDate(from)} bis ${formatDate(today)})`);
  const toRace = diffDays(today, RACE_DATE);
  if (toRace >= 0) lines.push(`Ziel: Halbmarathon am ${formatDate(RACE_DATE)} in ${RACE_GOAL} (noch ${toRace} Tage).`);
  const bw = bodyweightAt(bodyweights, today);
  if (bw !== null) {
    const inRange = bodyweights.filter((b) => b.date >= from && b.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
    const hist = inRange.length > 1 ? ` (im Zeitraum: ${inRange.map((b) => `${formatKg(b.kg)} kg am ${formatDate(b.date)}`).join(', ')})` : '';
    lines.push(`Körpergewicht aktuell: ${formatKg(bw)} kg${hist}.`);
  }
  lines.push(
    'Krafttraining: Gewichte pro Satz, „+“ = Zusatzgewicht zum Körpergewicht. Aufwärmsätze sind getrennt aufgeführt und zählen nicht.',
  );

  const inRange = sessions
    .filter((s) => s.status === 'done' && s.date >= from && s.date <= today)
    .sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1));
  lines.push('', `KRAFTTRAINING (${inRange.length} Trainings)`);
  if (inRange.length === 0) lines.push('Keine Trainings in diesem Zeitraum.');
  for (const s of inRange) {
    const min = s.finishedAt && s.finishedAt !== s.startedAt ? `${Math.round((s.finishedAt - s.startedAt) / 60000)} min` : 'nachgetragen';
    const bwText = s.bodyweightKg !== null ? ` · Körpergewicht ${formatKg(s.bodyweightKg)} kg` : '';
    lines.push('', `${dayLabel(s.date)} · ${s.name} · ${min}${bwText}`);
    for (const ex of s.exercises) lines.push(exerciseLine(ex, s.bodyweightKg));
    if (s.note.trim()) lines.push(`  Notiz: ${s.note.trim()}`);
  }

  const logs = new Map(runLogs.map((l) => [l.runId, l]));
  const planned = RUN_PLAN.filter((r) => r.date >= from && r.date <= today);
  const extraLogs = runLogs.filter((l) => l.done && l.date >= from && l.date <= today && !planned.some((r) => r.id === l.runId));
  if (planned.length || extraLogs.length) {
    lines.push('', 'LAUFEN (aufgezeichnet mit Strava, hier nur abgehakt)');
    for (const r of planned) {
      const l = logs.get(r.id);
      let status = r.optional ? 'nicht gemacht (optional)' : 'nicht abgehakt';
      if (l?.done) {
        const details: string[] = [];
        if (l.km !== null) details.push(`${formatOneDecimal(l.km)} km`);
        if (l.durationSec !== null) details.push(formatDuration(l.durationSec));
        if (l.km && l.durationSec) details.push(`${formatPace(l.durationSec / l.km)}/km`);
        status = `erledigt${l.date !== r.date ? ` am ${dayLabel(l.date)}` : ''}${details.length ? ` (${details.join(', ')})` : ''}`;
      }
      lines.push(`${dayLabel(r.date)} · ${runTitle(r)} · ${status}`);
    }
    for (const l of extraLogs) {
      const r = runById(l.runId);
      lines.push(`${dayLabel(l.date)} · ${r ? runTitle(r) : 'Lauf'} · erledigt`);
    }
  }
  return lines.join('\n');
}

// ---------- CSV ----------

function csvCell(v: string | number | null): string {
  if (v === null) return '';
  const s = typeof v === 'number' ? String(v).replace('.', ',') : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = [
  'Datum',
  'Art',
  'Einheit',
  'Übung',
  'Satz',
  'Satzart',
  'Gewicht kg',
  'Gewicht ist',
  'Körpergewicht kg',
  'Gesamt kg',
  'Wdh.',
  'je Seite',
  'Lauf km',
  'Lauf Zeit',
];

/** Tabelle für Excel/Numbers: Semikolon, Dezimalkomma, UTF-8 mit BOM. */
export function toCsv(sessions: readonly Session[], runLogs: readonly RunLog[]): string {
  const rows: Array<Array<string | number | null>> = [];
  const done = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1));
  type Row = { date: string; startedAt: number; cells: Array<string | number | null> };
  const all: Row[] = [];
  for (const s of done) {
    for (const ex of s.exercises) {
      let n = 0;
      for (const set of ex.sets) {
        if (!set.done || set.weightKg === null || set.reps === null) continue;
        n += 1;
        const total = ex.countsBodyweight ? effectiveLoad(ex, set.weightKg, s.bodyweightKg) : null;
        all.push({
          date: s.date,
          startedAt: s.startedAt,
          cells: [
            formatDate(s.date),
            'Kraft',
            s.name,
            ex.name,
            n,
            set.kind === 'warmup' ? 'Aufwärmen' : 'Arbeit',
            set.weightKg,
            ex.loadType === 'added' ? 'Zusatz' : 'Gewicht',
            s.bodyweightKg,
            total,
            set.reps,
            ex.perSide ? 'ja' : '',
            null,
            null,
          ],
        });
      }
    }
  }
  for (const l of runLogs) {
    if (!l.done) continue;
    const r = runById(l.runId);
    all.push({
      date: l.date,
      startedAt: parseLocal(l.date).getTime(),
      cells: [
        formatDate(l.date),
        'Lauf',
        r ? runTitle(r) : 'Lauf',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        l.km ?? r?.km ?? null,
        l.durationSec !== null ? formatDuration(l.durationSec) : null,
      ],
    });
  }
  all.sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1));
  rows.push(CSV_HEADER, ...all.map((r) => r.cells));
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

/** Dateiname mit Datum, z. B. training-sicherung-2026-12-15.json */
export function backupFileName(today: LocalDate, ext: 'json' | 'csv'): string {
  return ext === 'json' ? `training-sicherung-${today}.json` : `training-export-${today}.csv`;
}

/** Tage seit der letzten Sicherung – oder null, wenn (noch) keine Erinnerung nötig ist. */
export function backupReminder(opts: {
  lastBackupAt: number | null;
  createdAt: number;
  hasData: boolean;
  now: number;
  afterDays?: number;
}): { days: number; never: boolean } | null {
  if (!opts.hasData) return null;
  const since = opts.lastBackupAt ?? opts.createdAt;
  const days = diffDays(todayLocal(since), todayLocal(opts.now));
  if (days < (opts.afterDays ?? 14)) return null;
  return { days, never: opts.lastBackupAt === null };
}

/** "heute", "gestern", "vor 5 Tagen" */
export function daysAgoText(days: number): string {
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${days} Tagen`;
}
