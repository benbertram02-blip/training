import { useSyncExternalStore } from 'react';

/** Einfaches Hash-Routing: funktioniert auf GitHub Pages ohne Server-Regeln. */

export type Route =
  | { name: 'today' }
  | { name: 'week' }
  | { name: 'progress' }
  | { name: 'more' }
  | { name: 'workout'; id: string }
  | { name: 'summary'; id: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  switch (parts[0]) {
    case 'woche':
      return { name: 'week' };
    case 'fortschritt':
      return { name: 'progress' };
    case 'mehr':
      return { name: 'more' };
    case 'training':
      return parts[1] ? { name: 'workout', id: decodeURIComponent(parts[1]) } : { name: 'today' };
    case 'fertig':
      return parts[1] ? { name: 'summary', id: decodeURIComponent(parts[1]) } : { name: 'today' };
    default:
      return { name: 'today' };
  }
}

export const paths = {
  today: '/',
  week: '/woche',
  progress: '/fortschritt',
  more: '/mehr',
  workout: (id: string) => `/training/${encodeURIComponent(id)}`,
  summary: (id: string) => `/fertig/${encodeURIComponent(id)}`,
};

export function go(path: string, opts: { replace?: boolean } = {}) {
  const hash = `#${path}`;
  if (opts.replace) {
    history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (location.hash !== hash) {
    location.hash = hash;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parseHash(hash);
}
