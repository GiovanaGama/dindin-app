CREATE TABLE `caixinha_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`caixinha_id` text NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cdi_rates` (
	`date` text PRIMARY KEY NOT NULL,
	`rate` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `publis` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `caixinhas` ADD `cdi_pct` integer DEFAULT 120 NOT NULL;