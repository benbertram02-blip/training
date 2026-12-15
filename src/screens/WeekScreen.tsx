import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/instance';
import {
  createPastSession,
  loadWeek,
  moveItem,
  planExtra,
  removeExtraItem,
  resetWeekPlan,
  saveWeekPlan,
  setRunDone,
  skipItem,
  startSession,
} from '../db/repo';
import { RUN_PLAN } from '../domain/runPlan';
import type { Template, WeekPlan } from '../domain/types';
import {
  bonusNeighbourHint,
  canMove,
  conflictsAt,
  emptyWeekPlan,
  isEmptyWeekPlan,
  isExtraKey,
  legsBeforeRunHints,
  previewMove,
  type MoveMode,
  type WeekItem,
} from '../domain/week';
import {
  addDays,
  diffDays,
  formatDateShort,
  formatWeekRange,
  isoWeek,
  todayLocal,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  weekDates,
  weekdayOf,
  weekStartOf,
  type LocalDate,
} from '../lib/date';
import { Button, MenuItem, Sheet, Toggle } from '../ui/components';
import { useBusy, useNow } from '../ui/hooks';
import { IconArrowRight, IconBack, IconCheck, IconDots, IconInfo, IconPlus, IconSkip, IconTrash } from '../ui/icons';
import { go, paths } from '../ui/router';
import { useToast } from '../ui/toast';
import { itemStatusText, StatusMark } from './WeekStrip';

type SheetState =
  | { type: 'item'; key: string }
  | { type: 'move'; key: string }
  | { type: 'confirm'; key: string; to: LocalDate }
  | { type: 'day'; date: LocalDate }
  | { type: 'log'; date: LocalDate }
  | { type: 'reset' }
  | null;

const dayLabel = (d: LocalDate) => `${WEEKDAY_SHORT[weekdayOf(d)]} ${formatDateShort(d)}`;
const RUN_PLAN_START = weekStartOf(RUN_PLAN[0]!.date);
const RUN_PLAN_WEEKS = diffDays(RUN_PLAN_START, weekStartOf(RUN_PLAN[RUN_PLAN.length - 1]!.date)) / 7 + 1;

function weekTitle(weekStart: LocalDate, thisWeek: LocalDate): string {
  const d = diffDays(thisWeek, weekStart) / 7;
  if (d === 0) return 'Diese Woche';
  if (d === 1) return 'Nächste Woche';
  if (d === -1) return 'Letzte Woche';
  return `KW ${isoWeek(weekStart)}`;
}

export function WeekScreen({ weekStart: param }: { weekStart: LocalDate | null }) {
  const now = useNow(60_000);
  const today = todayLocal(now);
  const thisWeek = weekStartOf(today);
  const weekStart = param ?? thisWeek;
  const [sheet, setSheet] = useState<SheetState>(null);
  const [busy, run] = useBusy();
  const toast = useToast();

  const data = useLiveQuery(async () => {
    const [items, prev, next, plan, templates] = await Promise.all([
      loadWeek(db, weekStart, today),
      loadWeek(db, addDays(weekStart, -7), today),
      loadWeek(db, addDays(weekStart, 7), today),
      db.weekPlans.get(weekStart),
      db.templates.toArray(),
    ]);
    templates.sort((a, b) => a.order - b.order);
    return { items, around: [...prev, ...items, ...next], plan: plan ?? null, templates };
  }, [weekStart, today]);

  if (!data) return <div className="h-dvh" />;
  const { items, around, plan, templates } = data;
  const bonus = templates.find((t) => t.kind === 'bonus');
  const legHints = legsBeforeRunHints(items);
  const planWeek = diffDays(RUN_PLAN_START, weekStart) / 7 + 1;
  const lightWeek = items.some((i) => i.run?.lightWeek);
  const close = () => setSheet(null);
  const itemByKey = (key: string) => items.find((i) => i.key === key);
  const hintsFor = (item: WeekItem): string[] => {
    const out = legHints.filter((h) => h.key === item.key).map((h) => h.text);
    if (item.isBonus && item.status !== 'done') {
      const h = bonusNeighbourHint(item.date, around.filter((i) => i.key !== item.key || i.date !== item.date));
      if (h) out.push(h);
    }
    return out;
  };

  const navigate = (delta: number) => {
    const target = addDays(weekStart, 7 * delta);
    go(target === thisWeek ? paths.week : paths.weekOf(target), { replace: true });
  };

  /** Änderung mit „Rückgängig“ (nur Wochenplan, nicht dauerhafte Änderungen). */
  const withUndo = async (message: string, action: () => Promise<void>, undoable = true) => {
    const before: WeekPlan = plan ?? emptyWeekPlan(weekStart);
    await action();
    toast(message, undoable ? { label: 'Rückgängig', run: () => void saveWeekPlan(db, before) } : undefined);
  };

  const sheetItem = sheet && 'key' in sheet ? itemByKey(sheet.key) : undefined;

  return (
    <div className="pt-safe px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <header className="flex items-end justify-between gap-2 pt-5 pb-3">
        <div className="min-w-0">
          <div className="tnum text-[15px] text-muted">{formatWeekRange(weekStart)}</div>
          <h1 className="text-[32px] leading-tight font-bold tracking-tight">{weekTitle(weekStart, thisWeek)}</h1>
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Vorige Woche"
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2"
          >
            <IconBack />
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            aria-label="Nächste Woche"
            className="grid h-12 w-12 place-items-center rounded-full active:bg-surface-2"
          >
            <IconArrowRight />
          </button>
        </div>
      </header>

      <div className="-mt-1 mb-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        {planWeek >= 1 && planWeek <= RUN_PLAN_WEEKS && (
          <span className="rounded-full bg-run-soft px-2.5 py-1 font-medium text-run">
            Laufplan Woche {planWeek} von {RUN_PLAN_WEEKS}{lightWeek ? ' · leichte Woche' : ''}
          </span>
        )}
        {weekStart !== thisWeek && (
          <button
            type="button"
            onClick={() => go(paths.week, { replace: true })}
            className="min-h-8 rounded-full bg-surface-2 px-3 font-medium text-fg"
          >
            Zur aktuellen Woche
          </button>
        )}
      </div>

      <ol className="space-y-2">
        {weekDates(weekStart).map((d) => {
          const dayItems = items.filter((i) => i.date === d);
          const isToday = d === today;
          const past = d < today;
          return (
            <li key={d} className={`rounded-2xl bg-surface p-2 ${isToday ? 'ring-2 ring-accent' : ''}`}>
              <div className="flex items-center justify-between pl-2">
                <h2 className={`text-[15px] font-semibold ${past ? 'text-muted' : ''}`}>
                  {WEEKDAY_LONG[weekdayOf(d)]} <span className="tnum font-normal text-muted">{formatDateShort(d)}</span>
                  {isToday && (
                    <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[12px] font-semibold text-accent-ink">Heute</span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => setSheet({ type: 'day', date: d })}
                  aria-label={`${dayLabel(d)}: Einheit hinzufügen`}
                  className="grid h-11 w-11 place-items-center rounded-full text-muted active:bg-surface-2"
                >
                  <IconPlus size={20} />
                </button>
              </div>
              {dayItems.length === 0 ? (
                <p className="px-2 pb-1 text-[14px] text-muted">frei</p>
              ) : (
                <ul className="space-y-1">
                  {dayItems.map((item) => (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => setSheet({ type: 'item', key: item.key })}
                        aria-label={`${item.title}, ${itemStatusText(item)}${item.moved && item.originalDate ? `, ursprünglich ${dayLabel(item.originalDate)}` : ''}: Optionen`}
                        className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-surface-2 ${
                          item.status === 'skipped' ? 'opacity-60' : ''
                        }`}
                      >
                        <span className="grid w-5 place-items-center">
                          <StatusMark item={item} size={12} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-[16px] font-medium ${item.status === 'skipped' ? 'line-through' : ''}`}>
                            {item.title}
                          </span>
                          <span className="block text-[13px] text-muted">
                            {itemStatusText(item)}
                            {item.moved && item.originalDate && ` · sonst ${WEEKDAY_SHORT[weekdayOf(item.originalDate)]}`}
                            {item.run?.optional && ' · optional'}
                          </span>
                        </span>
                        <IconDots className="shrink-0 text-muted" />
                      </button>
                      {hintsFor(item).map((h) => (
                        <Hint key={h} text={h} />
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      <Legend />

      {plan && !isEmptyWeekPlan(plan) && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setSheet({ type: 'reset' })}>
          Woche zurücksetzen
        </Button>
      )}

      {/* Optionen für einen Termin */}
      <Sheet open={sheet?.type === 'item' && !!sheetItem} onClose={close} title={sheetItem?.title}>
        {sheet?.type === 'item' && sheetItem && (
          <ItemMenu
            item={sheetItem}
            today={today}
            weekStart={weekStart}
            skippedInPlan={plan?.skipped.includes(sheetItem.key) ?? false}
            busy={busy}
            onMove={() => setSheet({ type: 'move', key: sheetItem.key })}
            onToday={() => {
              const conflicts = conflictsAt(items, sheetItem.key, today);
              if (conflicts.length > 0) setSheet({ type: 'confirm', key: sheetItem.key, to: today });
              else {
                close();
                void run(() =>
                  withUndo(`${sheetItem.shortTitle} liegt jetzt auf heute`, () =>
                    moveItem(db, { weekStart, today, key: sheetItem.key, toDate: today, mode: 'move', permanent: false }),
                  ),
                );
              }
            }}
            onStart={() =>
              void run(async () => {
                if (!sheetItem.templateId) return;
                const id = await startSession(db, {
                  templateId: sheetItem.templateId,
                  date: today,
                  slotWeek: weekStart,
                  slotKey: sheetItem.key,
                  now: Date.now(),
                });
                close();
                go(paths.workout(id));
              })
            }
            onLog={() =>
              void run(async () => {
                if (!sheetItem.templateId) return;
                const id = await createPastSession(db, {
                  templateId: sheetItem.templateId,
                  date: sheetItem.date,
                  slotWeek: weekStart,
                  slotKey: sheetItem.key,
                });
                close();
                go(paths.edit(id));
              })
            }
            onSkip={(skip) => {
              close();
              void run(() =>
                withUndo(
                  skip ? `${sheetItem.shortTitle} ausgelassen` : `${sheetItem.shortTitle} wieder eingeplant`,
                  () => skipItem(db, weekStart, today, sheetItem.key, skip),
                ),
              );
            }}
            onRemoveExtra={() => {
              close();
              void run(() => withUndo('Bonus aus dem Plan genommen', () => removeExtraItem(db, weekStart, today, sheetItem.key)));
            }}
            onRunDone={(done) => {
              close();
              if (sheetItem.run) void setRunDone(db, sheetItem.run.id, done, sheetItem.date, Date.now());
            }}
            onOpenSession={() => {
              if (!sheetItem.sessionId) return;
              close();
              go(sheetItem.status === 'active' ? paths.workout(sheetItem.sessionId) : paths.session(sheetItem.sessionId));
            }}
          />
        )}
      </Sheet>

      {/* Neuen Tag wählen */}
      <Sheet open={sheet?.type === 'move' && !!sheetItem} onClose={close} title={sheetItem ? `${sheetItem.shortTitle} verschieben` : undefined}>
        {sheet?.type === 'move' && sheetItem && (
          <>
            <p className="pb-3 text-[15px] text-muted">Auf welchen Tag dieser Woche?</p>
            <div className="grid grid-cols-4 gap-2">
              {weekDates(weekStart).map((d) => {
                const others = items.filter((i) => i.date === d && i.key !== sheetItem.key);
                const disabled = d < today || d === sheetItem.date;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={disabled}
                    aria-label={`Auf ${WEEKDAY_LONG[weekdayOf(d)]} ${formatDateShort(d)}${others.length ? ` (dort: ${others.map((o) => o.shortTitle).join(', ')})` : ''}`}
                    onClick={() => setSheet({ type: 'confirm', key: sheetItem.key, to: d })}
                    className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl text-center disabled:opacity-35 ${
                      d === sheetItem.date ? 'bg-surface-3' : 'bg-surface-2 active:bg-surface-3'
                    }`}
                  >
                    <span className="text-[15px] font-semibold">{WEEKDAY_SHORT[weekdayOf(d)]}</span>
                    <span className="tnum text-[12px] text-muted">{formatDateShort(d)}</span>
                    <span className="flex h-3 items-center gap-1">
                      {others.map((o) => (
                        <StatusMark key={o.key} item={o} size={9} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="pt-3 text-[13px] text-muted">Quadrat = Krafttraining, Kreis = Lauf. Vergangene Tage sind gesperrt.</p>
          </>
        )}
      </Sheet>

      {/* Bestätigen, ggf. Tauschen / Beides / Dauerhaft */}
      <Sheet open={sheet?.type === 'confirm' && !!sheetItem} onClose={close} title="Verschieben">
        {sheet?.type === 'confirm' && sheetItem && (
          <ConfirmMove
            item={sheetItem}
            to={sheet.to}
            items={items}
            busy={busy}
            onCancel={close}
            onConfirm={(mode, permanent) => {
              close();
              const target = WEEKDAY_SHORT[weekdayOf(sheet.to)];
              const msg = permanent
                ? `${sheetItem.shortTitle} liegt ab jetzt immer am ${WEEKDAY_LONG[weekdayOf(sheet.to)]}`
                : mode === 'swap'
                  ? `Getauscht: ${sheetItem.shortTitle} am ${target}`
                  : `${sheetItem.shortTitle} auf ${target} verschoben`;
              void run(() =>
                withUndo(
                  msg,
                  () => moveItem(db, { weekStart, today, key: sheetItem.key, toDate: sheet.to, mode, permanent }),
                  !permanent,
                ),
              );
            }}
          />
        )}
      </Sheet>

      {/* Tag: Bonus einplanen oder Training nachtragen */}
      <Sheet open={sheet?.type === 'day'} onClose={close} title={sheet?.type === 'day' ? `${WEEKDAY_LONG[weekdayOf(sheet.date)]}, ${formatDateShort(sheet.date)}` : undefined}>
        {sheet?.type === 'day' && (
          <>
            {sheet.date >= today && bonus && (
              <MenuItem
                icon={<IconPlus />}
                disabled={busy}
                onClick={() => {
                  close();
                  const date = sheet.date;
                  void run(() => withUndo(`Bonus am ${WEEKDAY_SHORT[weekdayOf(date)]} eingeplant`, () => planExtra(db, weekStart, today, bonus.id, date)));
                }}
              >
                Bonus-Einheit einplanen
              </MenuItem>
            )}
            {sheet.date <= today && (
              <MenuItem icon={<IconCheck />} onClick={() => setSheet({ type: 'log', date: sheet.date })}>
                Training nachtragen
              </MenuItem>
            )}
            {bonus && sheet.date >= today && (
              <p className="px-3 pt-1 text-[13px] text-muted">{bonusNeighbourHint(sheet.date, around) ?? 'Passt gut – kein Brust- oder Rückentraining direkt daneben.'}</p>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={sheet?.type === 'log'} onClose={close} title="Welche Einheit?">
        {sheet?.type === 'log' && (
          <LogPicker
            templates={templates}
            date={sheet.date}
            items={items}
            busy={busy}
            onPick={(t, slot) =>
              void run(async () => {
                const id = await createPastSession(db, {
                  templateId: t.id,
                  date: sheet.date,
                  slotWeek: slot ? weekStart : null,
                  slotKey: slot?.key ?? null,
                });
                close();
                go(paths.edit(id));
              })
            }
          />
        )}
      </Sheet>

      <Sheet open={sheet?.type === 'reset'} onClose={close} title="Woche zurücksetzen?">
        <p className="text-[15px] text-muted">
          Verschiebungen, Auslassungen und eingeplante Bonus-Einheiten dieser Woche werden entfernt. Eingetragene Trainings und
          abgehakte Läufe bleiben erhalten. Dauerhafte Änderungen bleiben ebenfalls.
        </p>
        <div className="mt-4 space-y-2">
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
              close();
              void run(() => withUndo('Woche zurückgesetzt', () => resetWeekPlan(db, weekStart)));
            }}
          >
            Zurücksetzen
          </Button>
          <Button variant="ghost" className="w-full" onClick={close}>
            Abbrechen
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <p className="mx-2 mt-1 mb-1 flex gap-2 rounded-xl bg-warm-soft px-3 py-2 text-[14px] text-warm">
      <IconInfo size={18} className="mt-0.5 shrink-0" />
      <span>{text}</span>
    </p>
  );
}

function Legend() {
  const sample = (kind: WeekItem['kind'], status: WeekItem['status'], moved = false) =>
    ({ key: `${kind}${status}${moved}`, kind, status, moved }) as WeekItem;
  const entries: Array<[WeekItem, string]> = [
    [sample('strength', 'planned'), 'Kraft'],
    [sample('run', 'planned'), 'Lauf'],
    [sample('strength', 'done'), 'erledigt'],
    [sample('strength', 'planned', true), 'verschoben'],
    [sample('strength', 'skipped'), 'ausgelassen'],
  ];
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 px-1 text-[13px] text-muted" aria-label="Legende">
      {entries.map(([item, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <StatusMark item={item} size={10} />
          {label}
        </li>
      ))}
    </ul>
  );
}

function ItemMenu({
  item,
  today,
  weekStart,
  skippedInPlan,
  busy,
  onMove,
  onToday,
  onStart,
  onLog,
  onSkip,
  onRemoveExtra,
  onRunDone,
  onOpenSession,
}: {
  item: WeekItem;
  today: LocalDate;
  weekStart: LocalDate;
  skippedInPlan: boolean;
  busy: boolean;
  onMove: () => void;
  onToday: () => void;
  onStart: () => void;
  onLog: () => void;
  onSkip: (skip: boolean) => void;
  onRemoveExtra: () => void;
  onRunDone: (done: boolean) => void;
  onOpenSession: () => void;
}) {
  const movable = canMove(item) && weekStart >= weekStartOf(today);
  const isExtra = isExtraKey(item.key);
  const inThisWeek = today >= weekStart && today <= addDays(weekStart, 6);
  const isStrength = item.kind === 'strength';
  return (
    <>
      <p className="px-3 pb-2 text-[14px] text-muted">
        {WEEKDAY_LONG[weekdayOf(item.date)]}, {formatDateShort(item.date)} · {itemStatusText(item)}
        {item.moved && item.originalDate && ` (sonst ${WEEKDAY_SHORT[weekdayOf(item.originalDate)]})`}
      </p>
      {item.run && <p className="px-3 pb-2 text-[14px]">{item.run.content}</p>}

      {item.sessionId && (
        <MenuItem icon={<IconArrowRight />} onClick={onOpenSession}>
          {item.status === 'active' ? 'Training fortsetzen' : 'Training ansehen'}
        </MenuItem>
      )}
      {isStrength && item.status === 'planned' && item.date === today && (
        <MenuItem icon={<IconArrowRight />} onClick={onStart} disabled={busy}>
          Jetzt starten
        </MenuItem>
      )}
      {movable && (
        <MenuItem icon={<IconArrowRight />} onClick={onMove}>
          Auf anderen Tag verschieben
        </MenuItem>
      )}
      {movable && inThisWeek && item.date !== today && (
        <MenuItem icon={<IconArrowRight />} onClick={onToday} disabled={busy}>
          Auf heute legen
        </MenuItem>
      )}
      {isStrength && item.status === 'skipped' && item.date <= today && !item.sessionId && (
        <MenuItem icon={<IconCheck />} onClick={onLog} disabled={busy}>
          Doch gemacht – nachtragen
        </MenuItem>
      )}
      {item.run && item.date <= today && (
        <MenuItem icon={<IconCheck />} onClick={() => onRunDone(item.status !== 'done')}>
          {item.status === 'done' ? 'Doch nicht erledigt' : 'Als erledigt abhaken'}
        </MenuItem>
      )}
      {!isExtra && item.status === 'planned' && (
        <MenuItem icon={<IconSkip />} onClick={() => onSkip(true)} disabled={busy}>
          Diese Woche auslassen
        </MenuItem>
      )}
      {!isExtra && skippedInPlan && (
        <MenuItem icon={<IconSkip />} onClick={() => onSkip(false)} disabled={busy}>
          Wieder einplanen
        </MenuItem>
      )}
      {isExtra && !item.sessionId && (
        <MenuItem icon={<IconTrash />} danger onClick={onRemoveExtra} disabled={busy}>
          Aus dem Plan nehmen
        </MenuItem>
      )}
      {!movable && !item.sessionId && item.status !== 'done' && weekStart < weekStartOf(today) && (
        <p className="px-3 pt-2 text-[13px] text-muted">Vergangene Wochen lassen sich nicht mehr umplanen.</p>
      )}
    </>
  );
}

function ConfirmMove({
  item,
  to,
  items,
  busy,
  onCancel,
  onConfirm,
}: {
  item: WeekItem;
  to: LocalDate;
  items: readonly WeekItem[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: (mode: MoveMode, permanent: boolean) => void;
}) {
  const [permanent, setPermanent] = useState(false);
  const conflicts = conflictsAt(items, item.key, to);
  const canPermanent = item.key.startsWith('t:');
  const before = new Set(legsBeforeRunHints(items).map((h) => h.text));
  const newHints = (mode: MoveMode) =>
    legsBeforeRunHints(previewMove(items, item.key, to, mode))
      .map((h) => h.text)
      .filter((t) => !before.has(t));
  const swapHints = newHints('swap');
  const bothHints = newHints('both');
  const names = conflicts.map((c) => c.shortTitle).join(' und ');
  const fromDay = WEEKDAY_SHORT[weekdayOf(item.date)];
  const toDay = WEEKDAY_SHORT[weekdayOf(to)];

  return (
    <div>
      <p className="text-[17px] font-semibold">
        {item.shortTitle}: {dayLabel(item.date)} → {dayLabel(to)}
      </p>
      {conflicts.length > 0 && (
        <p className="mt-1 text-[15px] text-muted">
          Am {WEEKDAY_LONG[weekdayOf(to)]} liegt schon {names}.
        </p>
      )}

      {canPermanent && (
        <div className="mt-2 border-t border-line pt-1">
          <Toggle
            checked={permanent}
            onChange={setPermanent}
            label="Dauerhaft ändern"
            description={`Ab dieser Woche jede Woche am ${WEEKDAY_LONG[weekdayOf(to)]}${
              conflicts.length > 0 ? ` (beim Tauschen auch ${names} am ${WEEKDAY_LONG[weekdayOf(item.date)]})` : ''
            }. Frühere Wochen bleiben.`}
          />
        </div>
      )}

      <div className="mt-3 space-y-2">
        {conflicts.length > 0 ? (
          <>
            <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => onConfirm('swap', permanent)}>
              Tauschen ({names} auf {fromDay})
            </Button>
            {swapHints.map((h) => (
              <Hint key={`s${h}`} text={h} />
            ))}
            <Button size="lg" className="w-full" disabled={busy} onClick={() => onConfirm('both', permanent)}>
              Beides am {toDay}
            </Button>
            {bothHints.map((h) => (
              <Hint key={`b${h}`} text={h} />
            ))}
          </>
        ) : (
          <>
            {bothHints.map((h) => (
              <Hint key={h} text={h} />
            ))}
            <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => onConfirm('move', permanent)}>
              Verschieben
            </Button>
          </>
        )}
        <Button variant="ghost" className="w-full" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}

function LogPicker({
  templates,
  date,
  items,
  busy,
  onPick,
}: {
  templates: Template[];
  date: LocalDate;
  items: readonly WeekItem[];
  busy: boolean;
  onPick: (t: Template, slot: WeekItem | null) => void;
}) {
  return (
    <>
      <p className="px-3 pb-2 text-[14px] text-muted">
        Für {WEEKDAY_LONG[weekdayOf(date)]}, {formatDateShort(date)}. Danach trägst du die Sätze ein und hakst sie ab.
      </p>
      {templates.map((t) => {
        // Offener Termin dieser Einheit in der Woche? Dann wird er damit erledigt.
        const slot = items.find((i) => i.templateId === t.id && !i.sessionId && (i.status === 'planned' || i.status === 'skipped')) ?? null;
        return (
          <MenuItem key={t.id} onClick={() => onPick(t, slot)} disabled={busy}>
            {t.name}
            {slot && <span className="block text-[13px] text-muted">erledigt den Termin am {WEEKDAY_SHORT[weekdayOf(slot.date)]}</span>}
          </MenuItem>
        );
      })}
    </>
  );
}
