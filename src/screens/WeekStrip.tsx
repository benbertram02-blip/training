import type { CSSProperties } from 'react';
import { dayOfMonth, WEEKDAY_SHORT, weekDates, weekdayOf, type LocalDate } from '../lib/date';
import type { WeekItem } from '../domain/week';

export const STATUS_LABEL: Record<WeekItem['status'], string> = {
  planned: 'geplant',
  done: 'erledigt',
  skipped: 'ausgelassen',
  active: 'läuft',
};

export function itemStatusText(item: WeekItem): string {
  if (item.status === 'planned' && item.moved) return 'verschoben';
  return STATUS_LABEL[item.status];
}

/** Kleines Symbol: Quadrat = Kraft, Kreis = Lauf. Füllung zeigt den Status. */
export function StatusMark({ item, size = 10 }: { item: WeekItem; size?: number }) {
  const isRun = item.kind === 'run';
  const color = isRun ? 'var(--run)' : 'var(--accent)';
  const shape = isRun ? '9999px' : '3px';
  const style: CSSProperties = { width: size, height: size, borderRadius: shape };
  switch (item.status) {
    case 'done':
      return <span style={{ ...style, background: color }} />;
    case 'active':
      return <span style={{ ...style, background: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 35%, transparent)` }} />;
    case 'skipped':
      return <span style={{ ...style, border: '2px solid var(--muted)', opacity: 0.45 }} />;
    default:
      return <span style={{ ...style, border: `2px ${item.moved ? 'dashed' : 'solid'} ${color}` }} />;
  }
}

export function WeekStrip({
  weekStart,
  today,
  items,
  onSelect,
  selected,
}: {
  weekStart: LocalDate;
  today: LocalDate;
  items: readonly WeekItem[];
  onSelect?: (date: LocalDate) => void;
  selected?: LocalDate;
}) {
  return (
    <ol className="grid grid-cols-7 gap-1" aria-label="Diese Woche">
      {weekDates(weekStart).map((d) => {
        const dayItems = items.filter((i) => i.date === d);
        const isToday = d === today;
        const isSelected = selected === d;
        const label = `${WEEKDAY_SHORT[weekdayOf(d)]} ${dayOfMonth(d)}.: ${
          dayItems.length ? dayItems.map((i) => `${i.shortTitle} ${itemStatusText(i)}`).join(', ') : 'frei'
        }`;
        return (
          <li key={d}>
            <button
              type="button"
              onClick={() => onSelect?.(d)}
              aria-label={label}
              aria-current={isToday ? 'date' : undefined}
              className={`flex min-h-[72px] w-full flex-col items-center gap-1 rounded-2xl pt-2 pb-2 ${
                isSelected ? 'bg-surface-2 ring-2 ring-accent' : isToday ? 'bg-surface-2' : 'active:bg-surface'
              }`}
            >
              <span className={`text-[12px] font-medium ${isToday ? 'text-accent-text' : 'text-muted'}`}>
                {WEEKDAY_SHORT[weekdayOf(d)]}
              </span>
              <span
                className={`tnum grid h-7 w-7 place-items-center rounded-full text-[15px] font-semibold ${
                  isToday ? 'bg-accent text-accent-ink' : d < today ? 'text-muted' : 'text-fg'
                }`}
              >
                {dayOfMonth(d)}
              </span>
              <span className="flex h-3 items-center gap-1">
                {dayItems.map((i) => (
                  <StatusMark key={i.key} item={i} />
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
