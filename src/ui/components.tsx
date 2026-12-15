import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconClose } from './icons';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-semibold active:brightness-90',
  secondary: 'bg-surface-2 text-fg font-medium active:bg-surface-3',
  ghost: 'bg-transparent text-fg font-medium active:bg-surface-2',
  danger: 'bg-transparent text-danger font-medium active:bg-surface-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' }) {
  const sz = size === 'lg' ? 'min-h-14 px-5 text-[17px] rounded-2xl' : 'min-h-12 px-4 text-[15px] rounded-xl';
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 select-none transition-[filter,background-color] disabled:opacity-50 ${sz} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-surface p-4 ${className}`}>{children}</section>;
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`text-[12px] font-semibold tracking-[0.08em] text-muted uppercase ${className}`}>{children}</div>;
}

/** Bottom-Sheet: erreichbar mit dem Daumen. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        aria-label="Schließen"
        className="animate-fade absolute inset-0 bg-black/55"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className="animate-sheet pb-safe relative mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface px-4 pt-3 outline-none"
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-surface-3" />
        {title && (
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 id={titleId} className="text-[19px] font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="-mr-2 grid h-12 w-12 place-items-center rounded-full text-muted active:bg-surface-2"
            >
              <IconClose />
            </button>
          </div>
        )}
        <div className="pb-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Zeile in einem Sheet-Menü. */
export function MenuItem({
  icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] active:bg-surface-2 disabled:opacity-40 ${
        danger ? 'text-danger' : 'text-fg'
      }`}
    >
      {icon && <span className="text-muted">{icon}</span>}
      <span className="flex-1">{children}</span>
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
    >
      <span className="flex-1">
        <span className="block text-[16px]">{label}</span>
        {description && <span className="block text-[13px] text-muted">{description}</span>}
      </span>
      <span
        className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-surface-3'}`}
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-6' : 'left-1'}`}
        />
      </span>
    </button>
  );
}

/** − Wert + : einhändig bedienbar, ohne Tastatur. */
export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999,
  format = (v: number) => String(v),
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  format?: (v: number) => string;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-2">
      <span className="text-[16px]">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label}: weniger`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
          className="grid h-12 w-12 place-items-center rounded-xl bg-surface-2 text-[22px] active:bg-surface-3 disabled:opacity-35"
        >
          −
        </button>
        <span className="tnum w-16 text-center text-[17px] font-semibold" aria-live="polite">
          {format(value)}
        </span>
        <button
          type="button"
          aria-label={`${label}: mehr`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, Math.round((value + step) * 100) / 100))}
          className="grid h-12 w-12 place-items-center rounded-xl bg-surface-2 text-[22px] active:bg-surface-3 disabled:opacity-35"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Textfeld, das jede Eingabe sofort speichert. Während des Tippens zählt der
 * eigene Entwurf, damit keine Buchstaben verloren gehen.
 */
export function TextField({
  label,
  value,
  onValue,
  maxLength = 200,
  multiline = false,
  placeholder,
}: {
  label: string;
  value: string;
  onValue: (v: string) => void;
  maxLength?: number;
  multiline?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const common = {
    value: shown,
    maxLength,
    placeholder,
    onFocus: () => setDraft(value),
    onBlur: () => setDraft(null),
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value);
      onValue(e.target.value);
    },
    className:
      'mt-1 w-full rounded-xl bg-surface-2 px-3 text-[17px] outline-none focus:ring-2 focus:ring-accent ' +
      (multiline ? 'min-h-24 py-3' : 'h-12'),
  };
  return (
    <label className="block">
      <span className="text-[13px] text-muted">{label}</span>
      {multiline ? <textarea rows={3} {...common} /> : <input type="text" enterKeyHint="done" {...common} />}
    </label>
  );
}
