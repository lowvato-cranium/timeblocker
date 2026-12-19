import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
}

const DEFAULT_SETTINGS: TimerSettings = {
  workMinutes: 25,
  otherMinutes: 5,
  notificationMode: "sound",
  customSoundFilename: null,
  inactivityMinutes: 30,
  alarmColor: "#ff4444",
  recentTaskCount: 5,
};

const PULSE_WINDOW_SECONDS = 15;

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function TimerPanel({ onAddTask, onTimerEnd, onWorkStart, onWorkEnd, onPhaseChange, onSettingsLoad, inboxSection, recentSection }: Props) {
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [description, setDescription] = useState("");

  useEffect(() => {
    timerApi.getSettings().then((s) => {
      setSettings(s);
      setSettingsLoaded(true);
      onSettingsLoad?.(s);
    });
  }, []);

  const customSoundUrl = settings.customSoundFilename ? `/uploads/sounds/${settings.customSoundFilename}` : null;

  function handleNaturalTimerEnd() {
    if (settings.notificationMode === "sound") playNotificationSound(customSoundUrl);
    onTimerEnd?.();
  }

  const { phase, secondsLeft, startWork, startOther, stop } = useTimer({
    ...settings,
    onTimerEnd: handleNaturalTimerEnd,
    onWorkStart,
    onWorkEnd,
  });
  const running = phase !== "idle";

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

  useInactivity({
    minutes: settings.inactivityMinutes,
    alarmColor: settings.alarmColor,
    enabled: running,
    onInactive: stop,
  });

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

      <div className={`timer-display phase-${phase}`}>
        <div className="timer-phase-label">
          {phase === "idle" && "Ready"}
          {phase === "work" && "Work"}
          {phase === "other" && "Other Things"}
        </div>
        <div className="timer-clock">{formatTime(secondsLeft)}</div>
      </div>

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
