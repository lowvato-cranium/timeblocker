import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import { timerApi } from "./api";
import { playNotificationSound } from "./sound";
import { NOTIFICATION_MODES, NOTIFICATION_MODE_LABELS, type NotificationMode, type TimerSettings } from "./types";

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

const INACTIVITY_OPTIONS = [15, 30, 45, 60, 75, 90, 120] as const;

export function ConfigPage() {
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingSound, setUploadingSound] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    timerApi.getSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
  }, []);

  const customSoundUrl = settings.customSoundFilename ? `/uploads/sounds/${settings.customSoundFilename}` : null;

  async function persist(next: TimerSettings) {
    setSettings(next);
    setSaving(true);
    try {
      await timerApi.updateSettings(next);
    } finally {
      setSaving(false);
    }
  }

  function handleMinutesChange(field: "workMinutes" | "otherMinutes", value: number) {
    if (!Number.isFinite(value)) return;
    persist({ ...settings, [field]: value });
  }

  function handleNotificationModeChange(mode: NotificationMode) {
    persist({ ...settings, notificationMode: mode });
  }

  function handleInactivityChange(value: number) {
    persist({ ...settings, inactivityMinutes: value });
  }

  function handleSleepWakeColorChange(color: string) {
    persist({ ...settings, sleepWakeColor: color });
  }

  function handleAlarmColorChange(color: string) {
    persist({ ...settings, alarmColor: color });
  }

  // Edited as text and committed on blur, so decimals like "0.5" can be typed.
  const [scrollDraft, setScrollDraft] = useState<string | null>(null);
  function commitScrollSpeed() {
    if (scrollDraft === null) return;
    const value = Number(scrollDraft);
    setScrollDraft(null);
    if (!Number.isFinite(value) || value < 0.5 || value > 60) return;
    persist({ ...settings, activeTaskScrollspeed: value });
  }

  function handleRecentTaskCountChange(value: number) {
    if (!Number.isFinite(value) || value < 1) return;
    persist({ ...settings, recentTaskCount: value });
  }

  async function handleSoundFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSound(true);
    setSoundError(null);
    try {
      setSettings(await timerApi.uploadSound(file));
    } catch (err) {
      setSoundError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setUploadingSound(false);
      e.target.value = "";
    }
  }

  async function handleRemoveSound() {
    setUploadingSound(true);
    setSoundError(null);
    try {
      setSettings(await timerApi.removeSound());
    } finally {
      setUploadingSound(false);
    }
  }

  function handleTestSound() {
    playNotificationSound(customSoundUrl);
  }

  return (
    <div className="config-page">
      <header className="app-header">
        <Link className="back-link" to="/">
          ← Back
        </Link>
        <h1 style={{ margin: 0 }}>Settings</h1>
        <div />
      </header>
      <main className="config-body">
        <section className="config-section">
          <h3>Timer Durations</h3>
          <div className="config-row">
            <label>
              Work (min)
              <input
                type="number"
                min={1}
                max={180}
                value={settings.workMinutes}
                disabled={!loaded}
                onChange={(e) => handleMinutesChange("workMinutes", Number(e.target.value))}
              />
            </label>
            <label>
              Other things (min)
              <input
                type="number"
                min={1}
                max={180}
                value={settings.otherMinutes}
                disabled={!loaded}
                onChange={(e) => handleMinutesChange("otherMinutes", Number(e.target.value))}
              />
            </label>
          </div>
        </section>

        <section className="config-section">
          <h3>When a timer ends</h3>
          <div className="notification-mode-options">
            {NOTIFICATION_MODES.map((mode) => (
              <label key={mode} className="notification-mode-option">
                <input
                  type="radio"
                  name="notificationMode"
                  value={mode}
                  checked={settings.notificationMode === mode}
                  onChange={() => handleNotificationModeChange(mode)}
                  disabled={!loaded}
                />
                {NOTIFICATION_MODE_LABELS[mode]}
              </label>
            ))}
          </div>

          {settings.notificationMode === "sound" && (
            <div className="sound-settings" style={{ marginTop: "0.75rem" }}>
              <span className="muted">
                {settings.customSoundFilename ? "Using a custom sound" : "Using the default ding"}
              </span>
              <button type="button" onClick={handleTestSound}>
                Test
              </button>
              <label className="sound-upload-btn">
                {uploadingSound ? "Uploading..." : "Upload WAV"}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".wav,audio/wav"
                  onChange={handleSoundFileChange}
                  disabled={uploadingSound}
                  hidden
                />
              </label>
              {settings.customSoundFilename && (
                <button type="button" onClick={handleRemoveSound} disabled={uploadingSound}>
                  Use default ding
                </button>
              )}
              {soundError && <p className="error">{soundError}</p>}
            </div>
          )}
        </section>

        <section className="config-section">
          <h3>Inactivity alarm</h3>
          <p className="muted" style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.875rem" }}>
            If no interaction is detected while a timer is running, the background flashes until you interact. The timer keeps running.
          </p>
          <div className="config-row">
            <label>
              Alert after
              <select
                value={settings.inactivityMinutes}
                disabled={!loaded}
                onChange={(e) => handleInactivityChange(Number(e.target.value))}
              >
                {INACTIVITY_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </label>
            <label>
              Alarm color
              <div className="config-color-row">
                <input
                  type="color"
                  value={settings.alarmColor}
                  disabled={!loaded}
                  onChange={(e) => handleAlarmColorChange(e.target.value)}
                />
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  {settings.alarmColor}
                </span>
              </div>
            </label>
          </div>
        </section>

        <section className="config-section">
          <h3>Sleeping tasks</h3>
          <p className="muted" style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.875rem" }}>
            When a sleeping task's wake time arrives it moves to the Inbox and pulses in this color until you click it.
          </p>
          <div className="config-row">
            <label>
              Sleeping wake color
              <div className="config-color-row">
                <input
                  type="color"
                  value={settings.sleepWakeColor}
                  disabled={!loaded}
                  onChange={(e) => handleSleepWakeColorChange(e.target.value)}
                />
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  {settings.sleepWakeColor}
                </span>
              </div>
            </label>
          </div>
        </section>

        <section className="config-section">
          <h3>Mini timer</h3>
          <p className="muted" style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.875rem" }}>
            With more than one active task, the mini timer shows them one at a time, scrolling each into view in turn.
          </p>
          <div className="config-row">
            <label>
              Active task scroll speed (seconds)
              <input
                type="number"
                min={0.5}
                max={60}
                step={0.5}
                value={scrollDraft ?? settings.activeTaskScrollspeed}
                disabled={!loaded}
                onChange={(e) => setScrollDraft(e.target.value)}
                onBlur={commitScrollSpeed}
              />
            </label>
          </div>
        </section>

        <section className="config-section">
          <h3>Recent Task List</h3>
          <p className="muted" style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.875rem" }}>
            Number of recent (non-complete) tasks shown below the inbox in the timer panel.
          </p>
          <div className="config-row">
            <label>
              Items to show
              <input
                type="number"
                min={1}
                max={50}
                value={settings.recentTaskCount}
                disabled={!loaded}
                onChange={(e) => handleRecentTaskCountChange(Number(e.target.value))}
              />
            </label>
          </div>
        </section>

        {saving && <p className="muted">Saving...</p>}
      </main>
    </div>
  );
}
