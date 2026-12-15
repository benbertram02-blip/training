import type { ReactNode } from 'react';
import { IconBack } from './icons';
import { back } from './router';

/** Unterseite mit Zurück-Knopf oben links. */
export function Page({ title, backTo, children }: { title: string; backTo: string; children: ReactNode }) {
  return (
    <div className="pt-safe mx-auto max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <header className="flex items-center gap-1 pt-3 pb-2">
        <button
          type="button"
          onClick={() => back(backTo)}
          aria-label="Zurück"
          className="-ml-2 grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-surface-2"
        >
          <IconBack />
        </button>
        <h1 className="min-w-0 truncate text-[22px] leading-tight font-bold">{title}</h1>
      </header>
      <div className="space-y-3">{children}</div>
    </div>
  );
}
