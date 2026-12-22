import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ClosedEyeIcon } from "../tasks/TaskRow";
import { FlagIcon } from "../../shared/PageNav";
import { timerApi } from "./api";
import { playNotificationSound } from "./sound";
import { type TimerPhase, type TimerSettings } from "./types";
import { useInactivity } from "./useInactivity";
import { useTimer } from "./useTimer";

interface Props {
  onAddTask: (description: string) => Promise<void>;
  onTimerEnd?: () => void;
  onWorkStart?: () => void;
  onWorkEnd?: () => void;
  onPhaseChange?: (phase: TimerPhase) => void;
  onSettingsLoad?: (settings: TimerSettings) => void;
  inboxSection?: ReactNode;
  recentSection?: ReactNode;
  activeTaskTitles?: string[];
  highPriorityCount?: number;
  sleepingCount?: number;
}

const DEFAULT_SETTINGS: TimerSettings = {
  workMinutes: 25,
  otherMinutes: 5,
  notificationMode: "sound",
  customSoundFilename: null,
  inactivityMinutes: 30,
  alarmColor: "#ff4444",
  recentTaskCount: 5,
  sleepWakeColor: "#4488ff",
  activeTaskScrollspeed: 2.5,
};

const PULSE_WINDOW_SECONDS = 15;

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

interface PipWindow extends Window {}
type DocPipApi = { requestWindow(opts?: { width?: number; height?: number }): Promise<PipWindow> };

function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      const style = target.createElement("style");
      style.textContent = css;
      target.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = target.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.head.appendChild(link);
      }
    }
  }
}

// Shows one active task title at a time; with several, each scrolls up into
// view in turn, every `seconds`.
function ActiveTitleTicker({ titles, seconds }: { titles: string[]; seconds: number }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex((i) => (i >= titles.length ? 0 : i));
    if (titles.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % titles.length), Math.max(0.5, seconds) * 1000);
    return () => window.clearInterval(id);
  }, [titles.length, seconds]);
  const title = titles[index] ?? titles[0];
  return (
    <span className="timer-mini-tasks" title={titles.join("\n")}>
      <span key={`${index}:${title}`} className={titles.length > 1 ? "timer-mini-task-line scroll-in" : "timer-mini-task-line"}>
        {title}
      </span>
    </span>
  );
}

function MiniClock({ phase, secondsLeft, onRestore, floating, flash, alarmBg, pulse, activeTitles, scrollSeconds = 2.5, highPriorityCount = 0, sleepingCount = 0 }: { activeTitles?: string[]; scrollSeconds?: number; highPriorityCount?: number; sleepingCount?: number; phase: TimerPhase; secondsLeft: number; onRestore: () => void; floating?: boolean; flash?: boolean; alarmBg?: string | null; pulse?: boolean }) {
  return (
    <button
      type="button"
      className={`timer-mini phase-${phase}${floating ? " timer-mini-floating" : ""}${flash ? " sound-flash" : ""}${alarmBg ? " alarming" : ""}${pulse ? " mini-pulse-" + phase : ""}`}
      style={alarmBg ? ({ "--alarm-color": alarmBg } as React.CSSProperties) : undefined}
      onClick={onRestore}
      title="Click to restore the main window"
    >
      <span className="timer-mini-corner corner-left" title="High priority tasks">
        <FlagIcon />
        {highPriorityCount}
      </span>
      <span className="timer-mini-corner corner-right" title="Sleeping Dogs">
        <ClosedEyeIcon />
        {sleepingCount}
      </span>
      <span className="timer-phase-label">{phase === "idle" ? "Ready" : phase === "work" ? "Work" : "Other"}</span>
      <span className="timer-clock">{formatTime(secondsLeft)}</span>
      {activeTitles && activeTitles.length > 0 && (
        <ActiveTitleTicker titles={activeTitles} seconds={scrollSeconds} />
      )}
    </button>
  );
}

export function TimerPanel({ onAddTask, onTimerEnd, onWorkStart, onWorkEnd, onPhaseChange, onSettingsLoad, inboxSection, recentSection, activeTaskTitles = [], highPriorityCount = 0, sleepingCount = 0 }: Props) {
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [description, setDescription] = useState("");
  const [soundFlash, setSoundFlash] = useState(false);
  const [alarmBg, setAlarmBg] = useState<string | null>(null);

  useEffect(() => {
    timerApi.getSettings().then((s) => {
      setSettings(s);
      setSettingsLoaded(true);
      onSettingsLoad?.(s);
    });
  }, []);

  const customSoundUrl = settings.customSoundFilename ? `/uploads/sounds/${settings.customSoundFilename}` : null;

  function handleNaturalTimerEnd() {
    if (settings.notificationMode === "sound") {
      playNotificationSound(customSoundUrl);
      setSoundFlash(true);
      window.setTimeout(() => setSoundFlash(false), 2000);
    }
    onTimerEnd?.();
  }

  const { phase, secondsLeft, startWork, startOther, stop } = useTimer({
    ...settings,
    onTimerEnd: handleNaturalTimerEnd,
    onWorkStart,
    onWorkEnd,
  });
  const running = phase !== "idle";

  // Detached mini clock: a Document Picture-in-Picture window (always on top of
  // other apps) where supported, otherwise a fixed-position in-page widget.
  const [detached, setDetached] = useState(false);
  const [pipWindow, setPipWindow] = useState<PipWindow | null>(null);

  const restore = useCallback(() => {
    setPipWindow((w) => {
      w?.close();
      return null;
    });
    setDetached(false);
    window.focus();
  }, []);

  async function detach() {
    const api = (window as unknown as { documentPictureInPicture?: DocPipApi }).documentPictureInPicture;
    setDetached(true);
    if (!api) return;
    try {
      const w = await api.requestWindow({ width: 220, height: 120 });
      copyStyles(w.document);
      w.document.body.style.margin = "0";
      w.document.body.style.height = "100vh";
      w.addEventListener("pagehide", () => {
        setPipWindow(null);
        setDetached(false);
      });
      setPipWindow(w);
    } catch {
      // PiP refused (e.g. already open) — the in-page floating clock is used instead.
    }
  }

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  const totalPhaseSeconds = phase === "work" ? settings.workMinutes * 60 : settings.otherMinutes * 60;
  const elapsedInPhase = totalPhaseSeconds - secondsLeft;
  const isPulsing =
    running &&
    settings.notificationMode === "pulse" &&
    (secondsLeft <= PULSE_WINDOW_SECONDS || elapsedInPhase <= PULSE_WINDOW_SECONDS);

  useEffect(() => {
    const body = document.body;
    if (isPulsing) {
      body.classList.add("timer-pulse");
      body.classList.toggle("timer-pulse-work", phase === "work");
      body.classList.toggle("timer-pulse-other", phase === "other");
    } else {
      body.classList.remove("timer-pulse", "timer-pulse-work", "timer-pulse-other");
    }
    return () => {
      body.classList.remove("timer-pulse", "timer-pulse-work", "timer-pulse-other");
    };
  }, [isPulsing, phase]);

  const { notifyActivity } = useInactivity({
    minutes: settings.inactivityMinutes,
    alarmColor: settings.alarmColor,
    enabled: running,
    onInactive: () => {}, // the alarm flashes but the timer keeps running
    onAlarmChange: setAlarmBg,
  });

  // Mirror the parent window's color/sound cues onto the detached mini window.
  useEffect(() => {
    if (!pipWindow) return;
    const body = pipWindow.document.body;
    body.classList.toggle("timer-pulse", isPulsing);
    body.classList.toggle("timer-pulse-work", isPulsing && phase === "work");
    body.classList.toggle("timer-pulse-other", isPulsing && phase === "other");
  }, [pipWindow, isPulsing, phase]);

  // Interaction in the mini window counts as activity and silences the alarm.
  useEffect(() => {
    if (!pipWindow) return;
    const events = ["mousemove", "mousedown", "keydown", "touchstart"] as const;
    events.forEach((e) => pipWindow.document.addEventListener(e, notifyActivity, { passive: true }));
    return () => events.forEach((e) => pipWindow.document.removeEventListener(e, notifyActivity));
  }, [pipWindow, notifyActivity]);

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    const trimmed = description.trim();
    if (!trimmed) return;
    await onAddTask(trimmed);
    setDescription("");
  }

  return (
    <section className="timer-panel">
      <h2>Focus Timer</h2>
      {detached && pipWindow && createPortal(<MiniClock phase={phase} secondsLeft={secondsLeft} onRestore={restore} flash={soundFlash} alarmBg={alarmBg} pulse={isPulsing} activeTitles={activeTaskTitles} scrollSeconds={settings.activeTaskScrollspeed} highPriorityCount={highPriorityCount} sleepingCount={sleepingCount} />, pipWindow.document.body)}
      {detached && !pipWindow && <MiniClock floating phase={phase} secondsLeft={secondsLeft} onRestore={restore} flash={soundFlash} alarmBg={alarmBg} pulse={isPulsing} activeTitles={activeTaskTitles} scrollSeconds={settings.activeTaskScrollspeed} highPriorityCount={highPriorityCount} sleepingCount={sleepingCount} />}

      <form className="add-task-form" onSubmit={handleAddTask}>
        <label>
          Task
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What are you working on?"
          />
        </label>
        <button type="submit" disabled={!description.trim()}>
          Add task
        </button>
      </form>

      <div className="timer-phase-actions">
        <button
          type="button"
          className={`timer-phase-btn phase-work${phase === "work" ? " active" : ""}`}
          onClick={startWork}
          disabled={!settingsLoaded}
        >
          Start Work Timer
        </button>
        <button
          type="button"
          className={`timer-phase-btn phase-other${phase === "other" ? " active" : ""}`}
          onClick={startOther}
          disabled={!settingsLoaded}
        >
          Start Other Timer
        </button>
      </div>

      {detached ? (
        <button type="button" className="timer-detached-note" onClick={restore}>
          Timer is detached. Click to restore.
        </button>
      ) : (
        <div className={`timer-display phase-${phase}`}>
          <div className="timer-phase-label">
            {phase === "idle" && "Ready"}
            {phase === "work" && "Work"}
            {phase === "other" && "Other Things"}
          </div>
          <div className="timer-clock">{formatTime(secondsLeft)}</div>
          <button type="button" className="timer-pop-btn" onClick={detach}>
            Detach
          </button>
        </div>
      )}

      <div className="timer-controls">
        {running && (
          <button className="danger" onClick={stop}>
            Stop
          </button>
        )}
      </div>

      {inboxSection && <div className="timer-panel-inbox">{inboxSection}</div>}
      {recentSection && <div className="timer-panel-inbox">{recentSection}</div>}
    </section>
  );
}
