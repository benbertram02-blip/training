import type { ReactNode } from 'react';
import { IconMore, IconProgress, IconToday, IconWeek } from './icons';
import { go, paths, tabOf, type Route } from './router';

const TABS: Array<{ name: NonNullable<ReturnType<typeof tabOf>>; label: string; path: string; icon: ReactNode }> = [
  { name: 'today', label: 'Heute', path: paths.today, icon: <IconToday /> },
  { name: 'week', label: 'Woche', path: paths.week, icon: <IconWeek /> },
  { name: 'progress', label: 'Fortschritt', path: paths.progress, icon: <IconProgress /> },
  { name: 'more', label: 'Mehr', path: paths.more, icon: <IconMore /> },
];

export function TabBar({ route }: { route: Route }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur" aria-label="Bereiche">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
        {TABS.map((t) => {
          const active = tabOf(route) === t.name;
          return (
            <li key={t.name}>
              <button
                type="button"
                onClick={() => go(t.path)}
                aria-current={active ? 'page' : undefined}
                className={`flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[12px] font-medium ${
                  active ? 'text-accent-text' : 'text-muted'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
