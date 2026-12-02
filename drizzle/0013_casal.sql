CREATE TABLE `manual_incomes` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`kind` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shared_groups` (
	`card_id` text NOT NULL,
	`group_key` text NOT NULL,
	`pct` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_groups_pk` ON `shared_groups` (`card_id`,`group_key`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `shared_pct` integer;