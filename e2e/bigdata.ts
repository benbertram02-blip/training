import { makeExportFile, serializeExport } from '../src/db/backup';
import { CURRENT_DB_VERSION } from '../src/db/db';
import { parseImport } from '../src/db/importFile';
import { RUN_PLAN } from '../src/domain/runPlan';
import { defaultSettings, SEED_EXERCISES, SEED_TEMPLATES } from '../src/domain/seed';
import { buildSessionExercise, finishSession, newSession } from '../src/domain/session';
import type { BodyweightEntry, RunLog, Session, SessionExercise } from '../src/domain/types';
import { templateKey } from '../src/domain/week';
import { addDays, dateInWeek, weekStartOf, type LocalDate } from '../src/lib/date';

/**
 * Testdaten: viele echte Trainings (3 pro Woche, wie der Plan), erzeugt mit der App-Logik
 * und als Sicherungsdatei verpackt. Läufe bis „heute“ abgehakt.
 */
export function bigBackup(count: number, today: LocalDate): string {
  let n = 0;
  const makeId = () => `id-${++n}`;
  const exById = new Map(SEED_EXERCISES.map((e) => [e.id, e]));
  const regular = SEED_TEMPLATES.filter((t) => t.kind === 'regular');
  const weeks = Math.ceil(count / regular.length);
  const firstWeek = addDays(weekStartOf(today), -7 * weeks); // bis einschließlich letzter Woche
  const ts = (d: LocalDate, h: number, m = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+01:00`);

  const sessions: Session[] = [];
  const last = new Map<string, SessionExercise>();
  const bodyweights: BodyweightEntry[] = [];
  let bw = 84;

  for (let w = 0; w < weeks && sessions.length < count; w++) {
    const weekStart = addDays(firstWeek, 7 * w);
    if (w % 4 === 0) {
      bw = Math.round((bw - 0.2 + (w % 8 === 0 ? 0.3 : 0)) * 10) / 10;
      bodyweights.push({ id: makeId(), date: weekStart, kg: bw });
    }
    for (const t of regular) {
      if (sessions.length >= count) break;
      const weekday = t.schedule[0]?.weekday ?? 1;
      const date = dateInWeek(weekStart, weekday);
      const start = ts(date, 18);
      const exercises = t.exercises.map((p) => {
        const ex = exById.get(p.exerciseId)!;
        const built = buildSessionExercise(p, ex, last.get(ex.id) ?? null, makeId);
        // langsame Steigerung: alle 6 Wochen ein Schritt
        const base = ex.loadType === 'added' ? 5 : 30;
        const weight = base + Math.floor(w / 6) * p.stepKg;
        const sets = built.sets.map((s, i) => ({
          ...s,
          weightKg: s.kind === 'warmup' ? Math.round(weight * 0.5 * 4) / 4 : weight,
          reps: s.kind === 'warmup' ? 8 : p.repMin + ((w + i) % (p.repMax - p.repMin + 1)),
          done: true,
          doneAt: start + (i + 1) * 120_000,
        }));
        const done = { ...built, sets };
        last.set(ex.id, done);
        return done;
      });
      const s = newSession({
        id: makeId(),
        templateId: t.id,
        name: t.name,
        isBonus: false,
        date,
        now: start,
        bodyweightKg: bw,
        slotWeek: weekStart,
        slotKey: templateKey(t.id),
        exercises,
      });
      sessions.push(finishSession(s, start + 62 * 60_000));
    }
  }

  const runLogs: RunLog[] = RUN_PLAN.filter((r) => r.date < today).map((r) => ({
    runId: r.id,
    date: r.date,
    done: true,
    km: r.km,
    durationSec: Math.round(r.km * 330),
    updatedAt: ts(r.date, 8),
  }));

  const createdAt = ts(firstWeek, 9);
  const file = makeExportFile(
    {
      settings: [{ ...defaultSettings(createdAt), onboardingDone: true }],
      exercises: SEED_EXERCISES,
      templates: SEED_TEMPLATES,
      sessions,
      bodyweights,
      weekPlans: [],
      runLogs,
    },
    ts(today, 7),
  );
  const text = serializeExport(file);
  const check = parseImport(text);
  if (!check.ok) throw new Error(`Testdaten ungültig: ${check.error}`);
  if (file.dbVersion !== CURRENT_DB_VERSION) throw new Error('DB-Version');
  return text;
}
