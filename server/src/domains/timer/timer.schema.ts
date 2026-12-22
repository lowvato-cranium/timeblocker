import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "../auth/auth.schema.js";
import { NOTIFICATION_MODES } from "./timer.types.js";

export const timerSettings = sqliteTable("timer_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  workMinutes: integer("work_minutes").notNull().default(25),
  otherMinutes: integer("other_minutes").notNull().default(5),
  notificationMode: text("notification_mode", { enum: NOTIFICATION_MODES }).notNull().default("sound"),
  // Filename under data/uploads/sounds/, or null to use the built-in ding.
  customSoundFilename: text("custom_sound_filename"),
  inactivityMinutes: integer("inactivity_minutes").notNull().default(30),
  alarmColor: text("alarm_color").notNull().default("#ff4444"),
  recentTaskCount: integer("recent_task_count").notNull().default(5),
  sleepWakeColor: text("sleep_wake_color").notNull().default("#4488ff"),
  // Seconds each active task title stays up in the mini timer before the next scrolls in.
  activeTaskScrollspeed: real("active_task_scrollspeed").notNull().default(2.5),
});
