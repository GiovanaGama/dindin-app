ALTER TABLE `transactions` ADD `amount_bank_cents` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `amount_user_cents` integer;--> statement-breakpoint
UPDATE `transactions` SET `amount_bank_cents` = `amount_cents` WHERE `amount_bank_cents` IS NULL;
