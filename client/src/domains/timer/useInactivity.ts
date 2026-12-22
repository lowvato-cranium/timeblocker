import { useEffect, useRef } from "react";

interface UseInactivityOptions {
  minutes: number;
  alarmColor: string;
  enabled: boolean;
  onInactive: () => void;
  // Fired with the alarm color when the alarm trips, and null when it clears.
  onAlarmChange?: (color: string | null) => void;
}

// Tracks user interaction. When `enabled` and no interaction occurs for
// `minutes`, flashes the body background in `alarmColor` (via the
// `inactivity-alarm` class) and calls `onInactive`. The flashing continues until
// user interaction, in this window or via `notifyActivity`, regardless of
// whether the timer is still running.
export function useInactivity({ minutes, alarmColor, enabled, onInactive, onAlarmChange }: UseInactivityOptions) {
  const optsRef = useRef({ minutes, alarmColor, onInactive, onAlarmChange });
  optsRef.current = { minutes, alarmColor, onInactive, onAlarmChange };

  const timerRef = useRef<number | null>(null);
  const alarmedRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const activityRef = useRef<() => void>(() => {});
  const scheduleRef = useRef(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      alarmedRef.current = true;
      document.body.style.setProperty("--alarm-color", optsRef.current.alarmColor);
      document.body.classList.add("inactivity-alarm");
      optsRef.current.onAlarmChange?.(optsRef.current.alarmColor);
      optsRef.current.onInactive();
    }, optsRef.current.minutes * 60 * 1000);
  });

  // Start or cancel the countdown when enabled changes.
  useEffect(() => {
    if (enabled) {
      scheduleRef.current();
    } else {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [enabled]);

  // Listen for user activity for the lifetime of the component. Interaction
  // always clears the alarm, and restarts the countdown while enabled.
  useEffect(() => {
    function handleActivity() {
      if (alarmedRef.current) {
        clearAlarmStyle();
        alarmedRef.current = false;
        optsRef.current.onAlarmChange?.(null);
      }
      if (enabledRef.current) {
        scheduleRef.current();
      }
    }

    activityRef.current = handleActivity;
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"] as const;
    events.forEach((e) => document.addEventListener(e, handleActivity, { passive: true }));

    return () => {
      events.forEach((e) => document.removeEventListener(e, handleActivity));
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (alarmedRef.current) {
        clearAlarmStyle();
        alarmedRef.current = false;
      }
    };
  }, []);

  // Lets other windows (e.g. the detached mini timer) report interaction too.
  return { notifyActivity: () => activityRef.current() };
}

function clearAlarmStyle() {
  document.body.classList.remove("inactivity-alarm");
  document.body.style.removeProperty("--alarm-color");
}
