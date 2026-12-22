import { useCallback, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth, type AuthUser } from "./domains/auth/AuthContext";
import { LoginPage } from "./domains/auth/LoginPage";
import { useLabelCatalog } from "./domains/labels/useLabelCatalog";
import { RecentActivityPanel } from "./domains/tasks/RecentActivityPanel";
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
  const handleSettingsLoad = useCallback((s: TimerSettings) => {
    setRecentTaskCount(s.recentTaskCount);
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

  const rowProps = {
    labelCatalog,
    onUpdate: updateTask,
    onRemove: removeTask,
    onAddLabel: handleAddLabel,
    onRemoveLabel: removeLabel,
    onSetActive: handleSetActive,
    onAddSession: addSession,
  };

  const inboxTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.active &&
          t.status !== "complete" &&
          t.status !== "rejected" &&
          t.labels.length === 0 &&
          t.sessions.length === 0
      ),
    [tasks]
  );

  const activeTaskTitles = useMemo(() => tasks.filter((t) => t.active).map((t) => t.description), [tasks]);

  const recentTasks = useMemo(() => {
    const inboxIds = new Set(inboxTasks.map((t) => t.id));
    return tasks
      .filter((t) => t.status !== "complete" && !inboxIds.has(t.id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, recentTaskCount);
  }, [tasks, recentTaskCount, inboxTasks]);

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
            tasks={tasks}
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
