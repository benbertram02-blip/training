import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { db } from './db/instance';
import { activeSession } from './db/repo';
import { MoreScreen } from './screens/MoreScreen';
import { Onboarding } from './screens/Onboarding';
import { ExerciseScreen } from './screens/ExerciseScreen';
import { BackupScreen } from './screens/BackupScreen';
import { CatalogScreen, PlanScreen, TemplateScreen } from './screens/PlanScreens';
import { ProgressScreen } from './screens/ProgressScreen';
import { TodayScreen } from './screens/TodayScreen';
import { WeekScreen } from './screens/WeekScreen';
import { SummaryScreen } from './screens/workout/SummaryScreen';
import { WorkoutScreen } from './screens/workout/WorkoutScreen';
import { go, paths, tabOf, useRoute } from './ui/router';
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

  const withTabs = tabOf(route) !== null;

  let screen;
  switch (route.name) {
    case 'workout':
      screen = <WorkoutScreen key={route.id} id={route.id} />;
      break;
    case 'edit':
      screen = <WorkoutScreen key={`e${route.id}`} id={route.id} mode="edit" />;
      break;
    case 'summary':
      screen = <SummaryScreen key={route.id} id={route.id} />;
      break;
    case 'session':
      screen = <SummaryScreen key={`v${route.id}`} id={route.id} mode="view" />;
      break;
    case 'week':
      screen = <WeekScreen weekStart={route.weekStart} />;
      break;
    case 'progress':
      screen = <ProgressScreen tab={route.tab} />;
      break;
    case 'exercise':
      screen = <ExerciseScreen key={route.id} id={route.id} />;
      break;
    case 'more':
      screen = <MoreScreen />;
      break;
    case 'plan':
      screen = <PlanScreen />;
      break;
    case 'backup':
      screen = <BackupScreen />;
      break;
    case 'template':
      screen = <TemplateScreen key={route.id} id={route.id} />;
      break;
    case 'catalog':
      screen = <CatalogScreen key={route.id} id={route.id} />;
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
