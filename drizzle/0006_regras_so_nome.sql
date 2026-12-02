PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_category_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`pattern` text NOT NULL,
	`category_id` text,
	`friendly_name` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_category_rules`("id", "pattern", "category_id", "friendly_name", "created_at") SELECT "id", "pattern", "category_id", "friendly_name", "created_at" FROM `category_rules`;--> statement-breakpoint
DROP TABLE `category_rules`;--> statement-breakpoint
ALTER TABLE `__new_category_rules` RENAME TO `category_rules`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `category_rules_pattern_unique` ON `category_rules` (`pattern`);