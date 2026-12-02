CREATE TABLE `monthly_amounts` (
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`month` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monthly_amounts_pk` ON `monthly_amounts` (`kind`,`item_id`,`month`);