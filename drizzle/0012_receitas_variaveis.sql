CREATE TABLE `income_rules` (
	`pattern` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`income_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `income_kind` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `income_id` text;