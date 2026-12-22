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
// `minutes`, sets the body background to `alarmColor` and calls `onInactive`.
// User interaction after the alarm fires clears the background regardless of
// whether the timer is still running.
export function useInactivity({ minutes, alarmColor, enabled, onInactive, onAlarmChange }: UseInactivityOptions) {
  const optsRef = useRef({ minutes, alarmColor, onInactive, onAlarmChange });
  optsRef.current = { minutes, alarmColor, onInactive, onAlarmChange };

  const timerRef = useRef<number | null>(null);
  const alarmedRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const scheduleRef = useRef(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      alarmedRef.current = true;
      document.body.style.backgroundColor = optsRef.current.alarmColor;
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
        document.body.style.backgroundColor = "";
        alarmedRef.current = false;
        optsRef.current.onAlarmChange?.(null);
      }
      if (enabledRef.current) {
        scheduleRef.current();
      }
    }

    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"] as const;
    events.forEach((e) => document.addEventListener(e, handleActivity, { passive: true }));

    return () => {
      events.forEach((e) => document.removeEventListener(e, handleActivity));
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (alarmedRef.current) {
        document.body.style.backgroundColor = "";
        alarmedRef.current = false;
      }
    };
  }, []);
}
