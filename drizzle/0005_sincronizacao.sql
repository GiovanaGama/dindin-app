CREATE TABLE `card_bills` (
	`id` text PRIMARY KEY NOT NULL,
	`pluggy_bill_id` text NOT NULL,
	`card_id` text NOT NULL,
	`reference` text NOT NULL,
	`closing_date` text,
	`due_date` text NOT NULL,
	`total_cents` integer NOT NULL,
	`minimum_cents` integer,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `card_bills_pluggy_bill_id_unique` ON `card_bills` (`pluggy_bill_id`);--> statement-breakpoint
CREATE INDEX `card_bills_ref_idx` ON `card_bills` (`card_id`,`reference`);--> statement-breakpoint
ALTER TABLE `connections` ADD `slug` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `pending` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `transactions` ADD `pluggy_category_id` text;