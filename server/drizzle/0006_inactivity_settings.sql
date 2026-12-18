ALTER TABLE `timer_settings` ADD `inactivity_minutes` integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `timer_settings` ADD `alarm_color` text DEFAULT '#ff4444' NOT NULL;
