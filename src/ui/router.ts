import { useSyncExternalStore } from 'react';
import { isLocalDate, type LocalDate } from '../lib/date';

/** Einfaches Hash-Routing: funktioniert auf GitHub Pages ohne Server-Regeln. */

export type Route =
  | { name: 'today' }
  | { name: 'week'; weekStart: LocalDate | null }
  | { name: 'progress'; tab: 'overview' | 'history' }
  | { name: 'exercise'; id: string }
  | { name: 'more' }
  | { name: 'plan' }
  | { name: 'backup' }
  | { name: 'template'; id: string }
  | { name: 'catalog'; id: string }
  | { name: 'workout'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'summary'; id: string }
  | { name: 'session'; id: string };

const dec = (s: string | undefined) => (s ? decodeURIComponent(s) : '');

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  const [a, b, c] = parts;
  switch (a) {
    case 'woche':
      return { name: 'week', weekStart: b && isLocalDate(b) ? b : null };
    case 'fortschritt':
      if (b === 'uebung' && c) return { name: 'exercise', id: dec(c) };
      return { name: 'progress', tab: b === 'verlauf' ? 'history' : 'overview' };
    case 'mehr':
      if (b === 'plan' && c) return { name: 'template', id: dec(c) };
      if (b === 'plan') return { name: 'plan' };
      if (b === 'sicherung') return { name: 'backup' };
      if (b === 'uebung' && c) return { name: 'catalog', id: dec(c) };
      return { name: 'more' };
    case 'training':
      return b ? { name: 'workout', id: dec(b) } : { name: 'today' };
    case 'bearbeiten':
      return b ? { name: 'edit', id: dec(b) } : { name: 'today' };
    case 'fertig':
      return b ? { name: 'summary', id: dec(b) } : { name: 'today' };
    case 'verlauf':
      return b ? { name: 'session', id: dec(b) } : { name: 'progress', tab: 'history' };
    default:
      return { name: 'today' };
  }
}

const enc = encodeURIComponent;

export const paths = {
  today: '/',
  week: '/woche',
  weekOf: (weekStart: LocalDate) => `/woche/${weekStart}`,
  progress: '/fortschritt',
  history: '/fortschritt/verlauf',
  exercise: (id: string) => `/fortschritt/uebung/${enc(id)}`,
  more: '/mehr',
  plan: '/mehr/plan',
  backup: '/mehr/sicherung',
  template: (id: string) => `/mehr/plan/${enc(id)}`,
  catalog: (id: string) => `/mehr/uebung/${enc(id)}`,
  workout: (id: string) => `/training/${enc(id)}`,
  edit: (id: string) => `/bearbeiten/${enc(id)}`,
  summary: (id: string) => `/fertig/${enc(id)}`,
  session: (id: string) => `/verlauf/${enc(id)}`,
};

/** Zu welchem Tab eine Seite gehört (für die Leiste unten). */
export function tabOf(route: Route): 'today' | 'week' | 'progress' | 'more' | null {
  switch (route.name) {
    case 'today':
      return 'today';
    case 'week':
      return 'week';
    case 'progress':
    case 'exercise':
      return 'progress';
    case 'more':
    case 'plan':
    case 'backup':
      return 'more';
    default:
      return null;
  }
}

/** Wie viele Seiten der App vor der aktuellen liegen (steht im Verlauf des Browsers). */
function depth(): number {
  const st = history.state as { d?: unknown } | null;
  return typeof st?.d === 'number' ? st.d : 0;
}

export function go(path: string, opts: { replace?: boolean } = {}) {
  const hash = `#${path}`;
  if (opts.replace) {
    history.replaceState({ d: depth() }, '', hash);
  } else {
    if (location.hash === hash) return;
    history.pushState({ d: depth() + 1 }, '', hash);
  }
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  // Neue Seite beginnt oben (beim Zurückgehen bleibt die Position, die der Browser kennt).
  window.scrollTo(0, 0);
}

/** Zurück zur vorigen Seite der App – oder zur angegebenen, wenn es keine gibt (z. B. nach Neustart). */
export function back(fallback: string) {
  if (depth() > 0) history.back();
  else go(fallback, { replace: true });
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parseHash(hash);
}
