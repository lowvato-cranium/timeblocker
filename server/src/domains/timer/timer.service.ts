import { ValidationError } from "../../shared/errors.js";
import { timerRepository } from "./timer.repository.js";
import { deleteSound, discardUpload, isWavFile, promoteSound } from "./timer.storage.js";
import { NOTIFICATION_MODES, type NotificationMode, type TimerSettings } from "./timer.types.js";

const DEFAULT_SETTINGS: Omit<TimerSettings, "customSoundFilename"> & { customSoundFilename: null } = {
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

function assertValidMinutes(value: number, field: string) {
  if (!Number.isInteger(value) || value < 1 || value > 180) {
    throw new ValidationError(`${field} must be a whole number of minutes between 1 and 180`);
  }
}

export const timerService = {
  get(userId: string) {
    return timerRepository.find(userId) ?? { userId, ...DEFAULT_SETTINGS };
  },

  update(
    userId: string,
    workMinutes: number,
    otherMinutes: number,
    notificationMode?: string,
    inactivityMinutes?: number,
    alarmColor?: string,
    recentTaskCount?: number,
    sleepWakeColor?: string,
    activeTaskScrollspeed?: number
  ) {
    assertValidMinutes(workMinutes, "workMinutes");
    assertValidMinutes(otherMinutes, "otherMinutes");

    const values: Partial<{
      workMinutes: number;
      otherMinutes: number;
      notificationMode: NotificationMode;
      inactivityMinutes: number;
      alarmColor: string;
      recentTaskCount: number;
      sleepWakeColor: string;
      activeTaskScrollspeed: number;
    }> = { workMinutes, otherMinutes };

    if (notificationMode !== undefined) {
      if (!NOTIFICATION_MODES.includes(notificationMode as NotificationMode)) {
        throw new ValidationError("Invalid notification mode");
      }
      values.notificationMode = notificationMode as NotificationMode;
    }
    if (inactivityMinutes !== undefined) {
      if (!Number.isInteger(inactivityMinutes) || inactivityMinutes < 15 || inactivityMinutes > 480) {
        throw new ValidationError("inactivityMinutes must be a whole number between 15 and 480");
      }
      values.inactivityMinutes = inactivityMinutes;
    }
    if (alarmColor !== undefined) {
      if (!/^#[0-9a-fA-F]{6}$/.test(alarmColor)) {
        throw new ValidationError("alarmColor must be a valid hex color (e.g. #ff4444)");
      }
      values.alarmColor = alarmColor;
    }
    if (recentTaskCount !== undefined) {
      if (!Number.isInteger(recentTaskCount) || recentTaskCount < 1 || recentTaskCount > 50) {
        throw new ValidationError("recentTaskCount must be a whole number between 1 and 50");
      }
      values.recentTaskCount = recentTaskCount;
    }

    if (sleepWakeColor !== undefined) {
      if (!/^#[0-9a-fA-F]{6}$/.test(sleepWakeColor)) {
        throw new ValidationError("sleepWakeColor must be a valid hex color (e.g. #4488ff)");
      }
      values.sleepWakeColor = sleepWakeColor;
    }

    if (activeTaskScrollspeed !== undefined) {
      if (!Number.isFinite(activeTaskScrollspeed) || activeTaskScrollspeed < 0.5 || activeTaskScrollspeed > 60) {
        throw new ValidationError("activeTaskScrollspeed must be between 0.5 and 60 seconds");
      }
      values.activeTaskScrollspeed = activeTaskScrollspeed;
    }

    return timerRepository.upsert(userId, values);
  },

  // Owns the whole replacement rule: validate the staged upload, move it
  // into the served directory, point the user's settings at it, and only
  // then drop the file it replaced — so a failure at any step leaves the
  // previous sound both on disk and referenced.
  setCustomSound(userId: string, tempPath: string): TimerSettings {
    if (!isWavFile(tempPath)) {
      discardUpload(tempPath);
      throw new ValidationError("File content is not a valid WAV file");
    }

    const previousFilename = timerRepository.find(userId)?.customSoundFilename ?? null;
    const filename = promoteSound(tempPath, userId);
    const settings = timerRepository.upsert(userId, {
      customSoundFilename: filename,
      notificationMode: "sound",
    });
    deleteSound(previousFilename);
    return settings;
  },

  clearCustomSound(userId: string): TimerSettings {
    const previousFilename = timerRepository.find(userId)?.customSoundFilename ?? null;
    const settings = timerRepository.upsert(userId, { customSoundFilename: null });
    deleteSound(previousFilename);
    return settings;
  },
};
