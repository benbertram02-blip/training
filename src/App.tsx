import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { db } from './db/instance';
import { activeSession } from './db/repo';
import { MoreScreen } from './screens/MoreScreen';
import { Onboarding } from './screens/Onboarding';
import { Placeholder } from './screens/Placeholder';
import { TodayScreen } from './screens/TodayScreen';
import { SummaryScreen } from './screens/workout/SummaryScreen';
import { WorkoutScreen } from './screens/workout/WorkoutScreen';
import { go, paths, useRoute } from './ui/router';
import { TabBar } from './ui/TabBar';
import { ToastProvider } from './ui/toast';

let resumeChecked = false;

export function App() {
  const route = useRoute();
  const settings = useLiveQuery(async () => (await db.settings.get('app')) ?? null, []);

  // Design umschalten und für den nächsten Start merken (kein Aufblitzen).
  const theme = settings?.theme ?? 'dark';
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // egal
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f3f4f1' : '#0b0d0e');
  }, [theme]);

  // Nach dem Öffnen: laufendes Training direkt fortsetzen.
  useEffect(() => {
    if (resumeChecked) return;
    resumeChecked = true;
    void activeSession(db).then((s) => {
      if (s && (location.hash === '' || location.hash === '#/' || location.hash === '#')) {
        go(paths.workout(s.id), { replace: true });
      }
    });
  }, []);

  if (settings === undefined) return <div className="h-dvh" />;
  if (!settings?.onboardingDone) {
    return (
      <ToastProvider>
        <Onboarding />
      </ToastProvider>
    );
  }

  const withTabs = route.name === 'today' || route.name === 'week' || route.name === 'progress' || route.name === 'more';

  let screen;
  switch (route.name) {
    case 'workout':
      screen = <WorkoutScreen key={route.id} id={route.id} />;
      break;
    case 'summary':
      screen = <SummaryScreen key={route.id} id={route.id} />;
      break;
    case 'week':
      screen = <Placeholder title="Woche" text="Die Wochenansicht mit Verschieben kommt im nächsten Schritt." />;
      break;
    case 'progress':
      screen = <Placeholder title="Fortschritt" text="Verlauf, Diagramme und Countdown kommen im nächsten Schritt." />;
      break;
    case 'more':
      screen = <MoreScreen />;
      break;
    default:
      screen = <TodayScreen />;
  }

  return (
    <ToastProvider>
      <div className="mx-auto min-h-dvh max-w-md">{screen}</div>
      {withTabs && <TabBar route={route} />}
    </ToastProvider>
  );
}
