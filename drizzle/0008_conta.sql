CREATE TABLE `incomes` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`day` integer NOT NULL,
	`account_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `paid_source` text;--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `paid_tx_id` text;