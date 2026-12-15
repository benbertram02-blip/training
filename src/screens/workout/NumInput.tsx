import { useState } from 'react';
import { parseDecimal, parseIntSafe, toInputValue } from '../../lib/format';

/**
 * Zahlenfeld: Zifferntastatur, Komma und Punkt, jede Eingabe wird sofort
 * weitergegeben (und damit gespeichert). Solange das Feld aktiv ist, zeigt es
 * genau das Getippte, damit der Cursor nicht springt.
 */
export function NumInput({
  id,
  value,
  decimal,
  label,
  prefix,
  onValue,
  onFocus,
  done,
  placeholder = '–',
}: {
  id: string;
  value: number | null;
  decimal: boolean;
  label: string;
  prefix?: string;
  onValue: (v: number | null) => void;
  onFocus?: () => void;
  done?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (decimal ? toInputValue(value) : value === null ? '' : String(value));
  return (
    <div className="relative">
      {prefix && (
        <span className="pointer-events-none absolute top-1/2 left-1.5 -translate-y-1/2 text-[15px] font-semibold text-muted">
          {prefix}
        </span>
      )}
      <input
        id={id}
        inputMode={decimal ? 'decimal' : 'numeric'}
        enterKeyHint="done"
        autoComplete="off"
        aria-label={label}
        value={shown}
        placeholder={placeholder}
        onFocus={(e) => {
          setDraft(shown);
          onFocus?.();
          const el = e.currentTarget;
          el.select();
          // Wenn die Tastatur aufgeht, das Feld sichtbar halten.
          window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320);
        }}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const t = e.target.value;
          if (!/^[0-9.,]*$/.test(t)) return;
          setDraft(t);
          if (t.trim() === '') return onValue(null);
          const v = decimal ? parseDecimal(t) : parseIntSafe(t);
          if (v !== null) onValue(v);
        }}
        className={`tnum h-12 w-full rounded-xl text-center text-[19px] font-semibold outline-none focus:ring-2 focus:ring-accent ${
          prefix ? 'pl-3' : ''
        } ${done ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-fg'} placeholder:text-[15px] placeholder:font-normal placeholder:text-muted/70`}
      />
    </div>
  );
}
