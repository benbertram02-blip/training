import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/instance';
import { activeSession, loadAround, loadWeek, startSession } from '../db/repo';
import { backupReminder, daysAgoText } from '../domain/report';
import { RACE_DATE } from '../domain/runPlan';
import { workSetCount } from '../domain/session';
import type { Exercise, Session, Template } from '../domain/types';
import { bonusNeighbourHint, legsBeforeRunHints, type WeekItem } from '../domain/week';
import {
  addDays,
  diffDays,
  formatDateLong,
  formatDateShort,
  todayLocal,
  WEEKDAY_SHORT,
  weekdayOf,
  weekStartOf,
  type LocalDate,
} from '../lib/date';
import { Button, Card, Eyebrow } from '../ui/components';
import { useBusy, useNow } from '../ui/hooks';
import { IconArrowRight, IconCheck, IconDumbbell, IconInfo } from '../ui/icons';
import { go, paths } from '../ui/router';
import { RunCard } from './RunCard';
import { itemStatusText, WeekStrip } from './WeekStrip';

/** Grobe Dauer einer Einheit in Minuten (Pausen + ca. 40 s pro Satz). */
function estimateMinutes(t: Template): number {
  let sec = 0;
  for (const p of t.exercises) sec += p.warmupSets * 100 + p.sets * (p.restSec + 40);
  return Math.max(10, Math.round(sec / 60 / 5) * 5);
}

function repsLabel(min: number, max: number) {
  return min === max ? `${max}` : `${min}–${max}`;
}

export function TodayScreen() {
  const now = useNow(30_000);
  const today = todayLocal(now);
  const weekStart = weekStartOf(today);
  const [busy, run] = useBusy();

  const data = useLiveQuery(async () => {
    const [items, nextWeek, around, active, templates, exercises, sessions, settings, sessionCount] = await Promise.all([
      loadWeek(db, weekStart, today),
      loadWeek(db, addDays(weekStart, 7), today),
      loadAround(db, today, today),
      activeSession(db),
      db.templates.toArray(),
      db.exercises.toArray(),
      db.sessions.where('date').equals(today).toArray(),
      db.settings.get('app'),
      db.sessions.count(),
    ]);
    return { items, nextWeek, around, active: active ?? null, templates, exercises, sessions, settings, sessionCount };
  }, [weekStart, today]);

  if (!data) return <div className="h-dvh" />;

  const { items, nextWeek, around, active, templates, exercises, sessions, settings, sessionCount } = data;
  const reminder =
    settings && !active
      ? backupReminder({ lastBackupAt: settings.lastBackupAt, createdAt: settings.createdAt, hasData: sessionCount > 0, now })
      : null;
  const tById = new Map(templates.map((t) => [t.id, t]));
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const todays = items.filter((i) => i.date === today);
  // Feste Einheiten und eingeplante Bonus-Einheiten (b:) – ungeplante Trainings (x:) extra
  const strength = todays.filter((i) => i.kind === 'strength' && !i.key.startsWith('x:'));
  const runs = todays.filter((i) => i.kind === 'run');
  const bonusToday = todays.filter((i) => i.key.startsWith('x:'));
  const plannedBonusToday = strength.some((i) => i.isBonus);
  const plannedStrength = strength.filter((i) => i.status === 'planned');
  const legHints = legsBeforeRunHints(items);
  const bonusHint = bonusNeighbourHint(today, around);
  const bonusTemplate = templates.find((t) => t.kind === 'bonus');
  const daysToRace = diffDays(today, RACE_DATE);
  const isRestDay = strength.filter((i) => !i.isBonus).length === 0;
  const nextStrength = [...items, ...nextWeek].find((i) => i.kind === 'strength' && i.date > today && i.status === 'planned');

  const start = (templateId: string, item: WeekItem | null) =>
    run(async () => {
      const id = await startSession(db, {
        templateId,
        date: today,
        slotWeek: item ? weekStart : null,
        slotKey: item ? item.key : null,
        now: Date.now(),
      });
      go(paths.workout(id));
    });

  // Hauptknopf unten (Daumen-Reichweite)
  let primary: { label: string; onClick: () => void } | null = null;
  if (active) primary = { label: 'Training fortsetzen', onClick: () => go(paths.workout(active.id)) };
  else if (plannedStrength[0] && plannedStrength[0].templateId) {
    const first = plannedStrength[0];
    primary = {
      label: first.isBonus ? 'Bonus-Einheit starten' : 'Training starten',
      onClick: () => void start(first.templateId!, first),
    };
  } else if (isRestDay && runs.length === 0 && bonusTemplate) {
    // Kompletter Ruhetag: Bonus ist die einzige Option.
    primary = { label: 'Bonus-Einheit starten', onClick: () => void start(bonusTemplate.id, null) };
  }
  // An Lauftagen ohne Krafttraining steht der Lauf oben.
  const runFirst = isRestDay && runs.length > 0;
  const runCards = runs.map((r) => <RunCard key={r.key} item={r} today={today} />);

  return (
    <div className="pb-[calc(env(safe-area-inset-bottom)+168px)]">
      <header className="pt-safe px-4">
        <div className="flex items-end justify-between gap-3 pt-5 pb-3">
          <div className="min-w-0">
            <div className="text-[15px] text-muted">{formatDateLong(today)}</div>
            <h1 className="text-[32px] leading-tight font-bold tracking-tight">Heute</h1>
          </div>
          {daysToRace >= 0 && (
            <div className="shrink-0 rounded-full bg-run-soft px-3 py-1.5 text-right text-run">
              <div className="tnum text-[17px] leading-none font-bold">
                {daysToRace === 0 ? 'Heute!' : `${daysToRace} Tage`}
              </div>
              <div className="text-[11px] leading-tight font-medium">bis Halbmarathon</div>
            </div>
          )}
        </div>
        <WeekStrip weekStart={weekStart} today={today} items={items} onSelect={() => go(paths.week)} />
      </header>

      <main className="mt-3 space-y-3 px-4">
        {active && !strength.some((s) => s.sessionId === active.id) && !bonusToday.some((b) => b.sessionId === active.id) && (
          <ResumeCard session={active} />
        )}

        {strength.map((item) => {
          const t = item.templateId ? tById.get(item.templateId) : undefined;
          if (!t) return null;
          const session = item.sessionId ? sessions.find((s) => s.id === item.sessionId) : undefined;
          return (
            <StrengthCard
              key={item.key}
              item={item}
              template={t}
              exById={exById}
              session={session}
              hints={[
                ...legHints.filter((h) => h.key === item.key).map((h) => h.text),
                ...(item.isBonus && item.status === 'planned' && bonusHint ? [bonusHint] : []),
              ]}
              showStart={item.status === 'planned' && plannedStrength[0]?.key !== item.key && !active}
              onStart={() => void start(t.id, item)}
              busy={busy}
            />
          );
        })}

        {bonusToday.map((item) => (
          <DoneBonusCard key={item.key} item={item} session={sessions.find((s) => s.id === item.sessionId)} />
        ))}

        {runFirst && runCards}

        {isRestDay && (
          <Card>
            <Eyebrow>Krafttraining</Eyebrow>
            <h2 className="mt-1 text-[22px] font-bold">{runFirst ? 'Kein Krafttraining heute' : 'Ruhetag'}</h2>
            {nextStrength && (
              <p className="mt-1 text-[15px] text-muted">
                Nächste Einheit: {WEEKDAY_SHORT[weekdayOf(nextStrength.date)]}, {formatDateShort(nextStrength.date)} ·{' '}
                {nextStrength.title}
              </p>
            )}
            {bonusTemplate && !active && !plannedBonusToday && (
              <BonusInfo
                template={bonusTemplate}
                exById={exById}
                hint={bonusHint}
                onStart={primary ? null : () => void start(bonusTemplate.id, null)}
                busy={busy}
              />
            )}
          </Card>
        )}

        {!runFirst && runCards}

        {!isRestDay && bonusTemplate && !active && !plannedBonusToday && (
          <Card className="!p-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">{bonusTemplate.name}</div>
                <div className="text-[13px] text-muted">Freiwillig, an jedem Tag möglich</div>
              </div>
              <Button onClick={() => void start(bonusTemplate.id, null)} disabled={busy}>
                Starten
              </Button>
            </div>
            {bonusHint && <Hint text={bonusHint} />}
          </Card>
        )}

        {reminder && (
          <Card className="ring-1 ring-warm/40">
            <Eyebrow>Datensicherung</Eyebrow>
            <p className="mt-1 text-[16px] font-semibold">
              {reminder.never ? 'Noch keine Sicherung' : `Letzte Sicherung ${daysAgoText(reminder.days)}`}
            </p>
            <p className="mt-1 text-[14px] text-muted">Deine Daten liegen nur auf diesem Gerät. Eine Sicherung dauert ein paar Sekunden.</p>
            <Button className="mt-3 w-full" onClick={() => go(paths.backup)}>
              Jetzt sichern
            </Button>
          </Card>
        )}
      </main>

      {primary && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+68px)] z-20 px-4 pb-2">
          <div className="mx-auto max-w-md">
            <Button variant="primary" size="lg" className="w-full shadow-lg shadow-black/30" onClick={primary.onClick} disabled={busy}>
              {primary.label}
              <IconArrowRight size={20} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <p className="mt-2 flex gap-2 rounded-xl bg-warm-soft px-3 py-2 text-[14px] text-warm">
      <IconInfo size={18} className="mt-0.5 shrink-0" />
      <span>{text}</span>
    </p>
  );
}

function StrengthCard({
  item,
  template,
  exById,
  session,
  hints,
  showStart,
  onStart,
  busy,
}: {
  item: WeekItem;
  template: Template;
  exById: Map<string, Exercise>;
  session: Session | undefined;
  hints: string[];
  showStart: boolean;
  onStart: () => void;
  busy: boolean;
}) {
  const done = item.status === 'done';
  return (
    <Card className={done ? 'opacity-95' : ''}>
      <div className="flex items-center justify-between gap-2">
        <Eyebrow className="flex items-center gap-1.5 !text-accent-text">
          <IconDumbbell size={16} /> {item.isBonus ? 'Bonus' : 'Kraft'} · {WEEKDAY_SHORT[weekdayOf(item.date)]}
        </Eyebrow>
        <span className={`text-[13px] ${item.status === 'active' ? 'font-semibold text-accent-text' : 'text-muted'}`}>
          {itemStatusText(item)}
        </span>
      </div>
      <h2 className="mt-1 text-[24px] leading-tight font-bold tracking-tight">{template.name}</h2>
      {done && session ? (
        <button
          type="button"
          onClick={() => go(paths.summary(session.id))}
          className="mt-2 flex min-h-12 w-full items-center gap-2 rounded-xl bg-accent-soft px-3 text-left text-[15px] text-accent-text"
        >
          <IconCheck size={20} />
          <span className="flex-1">Erledigt · {workSetCount(session)} Arbeitssätze</span>
          <IconArrowRight size={18} />
        </button>
      ) : (
        <>
          <p className="mt-1 text-[14px] text-muted">
            {template.exercises.length} Übungen · ca. {estimateMinutes(template)} min
          </p>
          <ul className="mt-3 divide-y divide-line/60">
            {template.exercises.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                <span className="min-w-0 truncate">{exById.get(p.exerciseId)?.name ?? p.exerciseId}</span>
                <span className="tnum shrink-0 text-muted">
                  {p.sets} × {repsLabel(p.repMin, p.repMax)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {hints.map((h) => (
        <Hint key={h} text={h} />
      ))}
      {showStart && (
        <Button variant="secondary" className="mt-3 w-full" onClick={onStart} disabled={busy}>
          Diese Einheit starten
        </Button>
      )}
    </Card>
  );
}

function BonusInfo({
  template,
  exById,
  hint,
  onStart,
  busy,
}: {
  template: Template;
  exById: Map<string, Exercise>;
  hint: string | null;
  onStart: (() => void) | null;
  busy: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl bg-surface-2 p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{template.name}</div>
          <div className="text-[14px] text-muted">
            {template.exercises.map((p) => exById.get(p.exerciseId)?.name).join(' · ')} – freiwillig
          </div>
        </div>
        {onStart && (
          <Button variant="secondary" className="shrink-0 !bg-surface-3" onClick={onStart} disabled={busy}>
            Starten
          </Button>
        )}
      </div>
      {hint && <Hint text={hint} />}
    </div>
  );
}

function ResumeCard({ session }: { session: Session }) {
  return (
    <Card className="ring-2 ring-accent">
      <Eyebrow className="!text-accent-text">Offenes Training</Eyebrow>
      <h2 className="mt-1 text-[22px] font-bold">{session.name}</h2>
      <p className="text-[14px] text-muted">
        Begonnen am {formatDateShort(session.date as LocalDate)} · {workSetCount(session)} Arbeitssätze abgehakt
      </p>
    </Card>
  );
}

function DoneBonusCard({ item, session }: { item: WeekItem; session: Session | undefined }) {
  return (
    <Card>
      <Eyebrow className="flex items-center gap-1.5 !text-accent-text">
        <IconDumbbell size={16} /> {item.isBonus ? 'Bonus' : 'Kraft'} · {itemStatusText(item)}
      </Eyebrow>
      <h2 className="mt-1 text-[20px] font-bold">{item.title}</h2>
      {session && (
        <button
          type="button"
          onClick={() => go(session.status === 'done' ? paths.summary(session.id) : paths.workout(session.id))}
          className="mt-2 flex min-h-12 w-full items-center gap-2 rounded-xl bg-surface-2 px-3 text-left text-[15px]"
        >
          <span className="flex-1">{workSetCount(session)} Arbeitssätze</span>
          <IconArrowRight size={18} />
        </button>
      )}
    </Card>
  );
}
