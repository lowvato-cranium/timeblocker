import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth, type AuthUser } from "./domains/auth/AuthContext";
import { LoginPage } from "./domains/auth/LoginPage";
import { useLabelCatalog } from "./domains/labels/useLabelCatalog";
import { RecentActivityPanel } from "./domains/tasks/RecentActivityPanel";
import { SleepingDogs } from "./domains/tasks/SleepingDogs";
import { ReportsPage } from "./domains/tasks/ReportsPage";
import { InboxSection, RecentTaskSection, TaskList } from "./domains/tasks/TaskList";
import { useTasks } from "./domains/tasks/useTasks";
import { ConfigPage } from "./domains/timer/ConfigPage";
import { TimerPanel } from "./domains/timer/TimerPanel";
import type { TimerPhase, TimerSettings } from "./domains/timer/types";
import { ArrowUpIcon, FlagIcon, InboxIcon, PageNav } from "./shared/PageNav";

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function AuthenticatedApp({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const {
    tasks,
    loading: tasksLoading,
    addTask,
    updateTask,
    removeTask,
    addLabel,
    removeLabel,
    setActive,
    startSession,
    stopSession,
    addSession,
    startActiveSessions,
    stopActiveSessions,
  } = useTasks();
  const { labels: labelCatalog, refresh: refreshLabelCatalog } = useLabelCatalog();

  const [recentTaskCount, setRecentTaskCount] = useState(5);
  const [sleepWakeColor, setSleepWakeColor] = useState("#4488ff");
  const handleSettingsLoad = useCallback((s: TimerSettings) => {
    setRecentTaskCount(s.recentTaskCount);
    setSleepWakeColor(s.sleepWakeColor);
  }, []);

  const timerPhaseRef = useRef<TimerPhase>("idle");
  const handlePhaseChange = useCallback((phase: TimerPhase) => {
    timerPhaseRef.current = phase;
  }, []);

  const handleTimerEnd = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }, []);

  const handleWorkStart = useCallback(() => {
    startActiveSessions();
  }, [startActiveSessions]);

  const handleWorkEnd = useCallback(() => {
    stopActiveSessions();
  }, [stopActiveSessions]);

  const handleSetActive = useCallback(
    async (taskId: string, active: boolean) => {
      await setActive(taskId, active);
      if (active && timerPhaseRef.current === "work") {
        await startSession(taskId);
      } else if (!active) {
        await stopSession(taskId);
      }
    },
    [setActive, startSession, stopSession]
  );

  const handleAddLabel = useCallback(
    async (taskId: string, key: string, value: string) => {
      await addLabel(taskId, key, value);
      refreshLabelCatalog();
    },
    [addLabel, refreshLabelCatalog]
  );

  // Re-evaluated periodically so sleeping tasks wake on time.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const rowProps = {
    wakeColor: sleepWakeColor,
    labelCatalog,
    onUpdate: updateTask,
    onRemove: removeTask,
    onAddLabel: handleAddLabel,
    onRemoveLabel: removeLabel,
    onSetActive: handleSetActive,
    onAddSession: addSession,
  };

  // Any task with a wake time is out of the main list: asleep ones sit in
  // Sleeping Dogs, woken ones in the Inbox until acknowledged.
  const sleepingTasks = useMemo(() => tasks.filter((t) => t.sleepUntil !== null && t.sleepUntil > now), [tasks, now]);
  const wokenTasks = useMemo(() => tasks.filter((t) => t.sleepUntil !== null && t.sleepUntil <= now), [tasks, now]);
  const awakeTasks = useMemo(() => tasks.filter((t) => t.sleepUntil === null), [tasks]);

  // Open (not complete/rejected), not asleep, with a "priority:1-..." (High) label.
  const highPriorityCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status !== "complete" &&
          t.status !== "rejected" &&
          !(t.sleepUntil !== null && t.sleepUntil > now) &&
          t.labels.some((l) => l.key === "priority" && /^1(\D|$)/.test(l.value))
      ).length,
    [tasks, now]
  );

  const inboxTasks = useMemo(
    () => [
      ...wokenTasks,
      ...awakeTasks.filter(
        (t) =>
          !t.active &&
          t.status !== "complete" &&
          t.status !== "rejected" &&
          t.labels.length === 0 &&
          t.sessions.length === 0
      ),
    ],
    [awakeTasks, wokenTasks]
  );

  const activeTaskTitles = useMemo(() => tasks.filter((t) => t.active).map((t) => t.description), [tasks]);

  const recentTasks = useMemo(() => {
    const inboxIds = new Set(inboxTasks.map((t) => t.id));
    return awakeTasks
      .filter((t) => t.status !== "complete" && !inboxIds.has(t.id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, recentTaskCount);
  }, [awakeTasks, recentTaskCount, inboxTasks]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>timeBlocker</h1>
        <div className="app-header-user">
          <Link className="nav-link" to="/reports">
            Reports
          </Link>
          <Link className="nav-link" to="/config">
            Settings
          </Link>
          <span>{user.username}</span>
          <button onClick={onLogout}>Sign out</button>
        </div>
      </header>
      <main className="app-main">
        <TimerPanel
          onAddTask={addTask}
          activeTaskTitles={activeTaskTitles}
          highPriorityCount={highPriorityCount}
          sleepingCount={sleepingTasks.length}
          onTimerEnd={handleTimerEnd}
          onWorkStart={handleWorkStart}
          onWorkEnd={handleWorkEnd}
          onPhaseChange={handlePhaseChange}
          onSettingsLoad={handleSettingsLoad}
          inboxSection={
            !tasksLoading ? (
              <InboxSection tasks={inboxTasks} {...rowProps} />
            ) : undefined
          }
          recentSection={
            !tasksLoading ? (
              <RecentTaskSection tasks={recentTasks} {...rowProps} />
            ) : undefined
          }
        />
        <div className="left-col">
          <TaskList
            tasks={awakeTasks}
            loading={tasksLoading}
            {...rowProps}
          />
          <PageNav
            links={[
              { key: "top", label: "Top", icon: <ArrowUpIcon />, onClick: scrollToTop },
              { key: "inbox", label: "Inbox", icon: <InboxIcon />, onClick: () => scrollToSection("inbox-section") },
              { key: "priority", label: "Priority", icon: <FlagIcon />, onClick: () => scrollToSection("priority-section") },
            ]}
          />
        </div>
      </main>
      <RecentActivityPanel tasks={tasks} onUpdate={updateTask} onAddSession={addSession} />
      <SleepingDogs tasks={sleepingTasks} onUpdate={updateTask} />
    </div>
  );
}

function Home() {
  const { user, loading, logout } = useAuth();

  if (loading) return <div className="center-screen">Loading...</div>;
  if (!user) return <LoginPage />;

  return <AuthenticatedApp user={user} onLogout={() => logout()} />;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="center-screen">Loading...</div>;
  if (!user) return <Navigate to="/" replace />;

  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/reports"
          element={
            <RequireAuth>
              <ReportsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/config"
          element={
            <RequireAuth>
              <ConfigPage />
            </RequireAuth>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
