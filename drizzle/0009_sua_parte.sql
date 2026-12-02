CREATE TABLE `bill_overrides` (
	`card_id` text NOT NULL,
	`reference` text NOT NULL,
	`mine_cents` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bill_overrides_pk` ON `bill_overrides` (`card_id`,`reference`);