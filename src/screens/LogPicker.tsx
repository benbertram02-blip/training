import type { Template } from '../domain/types';
import type { WeekItem } from '../domain/week';
import { formatDateShort, WEEKDAY_LONG, WEEKDAY_SHORT, weekdayOf, type LocalDate } from '../lib/date';
import { MenuItem } from '../ui/components';

/** Auswahl beim Nachtragen: welche Einheit wurde gemacht? */
export function LogPicker({
  templates,
  date,
  slotFor,
  busy,
  onPick,
}: {
  templates: Template[];
  date: LocalDate;
  slotFor?: (t: Template) => WeekItem | null;
  busy: boolean;
  onPick: (t: Template, slot: WeekItem | null) => void;
}) {
  return (
    <>
      <p className="px-3 pb-2 text-[14px] text-muted">
        Für {WEEKDAY_LONG[weekdayOf(date)]}, {formatDateShort(date)}. Danach trägst du die Sätze ein und hakst sie ab.
      </p>
      {templates.map((t) => {
        const slot = slotFor?.(t) ?? null;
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
