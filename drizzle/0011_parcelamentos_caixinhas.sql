CREATE TABLE `caixinhas` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`basis_points` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `installment_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`kind` text NOT NULL,
	`group_key` text,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`total` integer NOT NULL,
	`purchase_date` text,
	`first_ref` text NOT NULL,
	`holder` text DEFAULT 'me' NOT NULL,
	`category_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
