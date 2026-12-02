CREATE TABLE `card_finals` (
	`id` text PRIMARY KEY NOT NULL,
	`institution` text NOT NULL,
	`last4` text NOT NULL,
	`holder` text NOT NULL,
	`holder_name` text,
	`card_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `card_finals_unique` ON `card_finals` (`institution`,`last4`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `card_last4` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `holder` text;