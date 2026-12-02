CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`pluggy_account_id` text NOT NULL,
	`name` text NOT NULL,
	`balance_cents` integer,
	`balance_at` text,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_pluggy_account_id_unique` ON `accounts` (`pluggy_account_id`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`detail` text
);
--> statement-breakpoint
CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`pluggy_account_id` text NOT NULL,
	`last4` text,
	`nickname_bank` text NOT NULL,
	`nickname_user` text,
	`closing_day_bank` integer,
	`closing_day_user` integer,
	`due_day_bank` integer,
	`due_day_user` integer,
	`limit_cents` integer,
	`available_cents` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cards_pluggy_account_id_unique` ON `cards` (`pluggy_account_id`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` (`name`);--> statement-breakpoint
CREATE TABLE `category_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`pattern` text NOT NULL,
	`category_id` text NOT NULL,
	`friendly_name` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_rules_pattern_unique` ON `category_rules` (`pattern`);--> statement-breakpoint
CREATE TABLE `checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`origin` text NOT NULL,
	`card_id` text,
	`fixed_bill_id` text,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`due_date` text NOT NULL,
	`adjusted_due_date` text NOT NULL,
	`paid_at` text,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`fixed_bill_id`) REFERENCES `fixed_bills`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checklist_unique` ON `checklist_items` (`month`,`origin`,`card_id`,`fixed_bill_id`);--> statement-breakpoint
CREATE TABLE `connections` (
	`id` text PRIMARY KEY NOT NULL,
	`pluggy_item_id` text NOT NULL,
	`institution` text NOT NULL,
	`status` text DEFAULT 'ok' NOT NULL,
	`consent_expires_at` text,
	`last_sync_at` text,
	`last_error` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connections_pluggy_item_id_unique` ON `connections` (`pluggy_item_id`);--> statement-breakpoint
CREATE TABLE `fixed_bills` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`method` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`estimated` integer DEFAULT false NOT NULL,
	`due_day` integer NOT NULL,
	`account_id` text,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `holidays` (
	`date` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reserves` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`monthly_cents` integer NOT NULL,
	`type` text NOT NULL,
	`link_kind` text NOT NULL,
	`link_value` text,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`pluggy_id` text,
	`source` text NOT NULL,
	`card_id` text,
	`account_id` text,
	`kind` text NOT NULL,
	`description_bank` text NOT NULL,
	`name_user` text,
	`name_ai` text,
	`amount_cents` integer NOT NULL,
	`purchase_date` text NOT NULL,
	`posted_date` text,
	`bill_reference` text,
	`bill_reference_user` text,
	`installment_total` integer,
	`installment_number` integer,
	`installment_group` text,
	`category_id` text,
	`category_source` text,
	`ai_confidence` integer,
	`needs_review` integer DEFAULT false NOT NULL,
	`reserve_id` text,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_pluggy_id_unique` ON `transactions` (`pluggy_id`);--> statement-breakpoint
CREATE INDEX `tx_bill_idx` ON `transactions` (`card_id`,`bill_reference`);--> statement-breakpoint
CREATE INDEX `tx_date_idx` ON `transactions` (`purchase_date`);