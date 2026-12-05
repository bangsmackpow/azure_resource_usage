CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_account_user_id` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `price_cache` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`currency_code` text NOT NULL,
	`items_json` text NOT NULL,
	`fetched_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_price_cache_fetched` ON `price_cache` (`fetched_at`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `idx_session_user_id` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `snapshot_resources` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot_id` text NOT NULL,
	`arm_id` text NOT NULL,
	`subscription_id` text NOT NULL,
	`subscription_name` text,
	`resource_group` text NOT NULL,
	`name` text NOT NULL,
	`resource_type` text NOT NULL,
	`service_category` text NOT NULL,
	`location` text NOT NULL,
	`sku_name` text,
	`sku_tier` text,
	`kind` text,
	`power_state` text,
	`tags_json` text DEFAULT '{}' NOT NULL,
	`properties_json` text DEFAULT '{}' NOT NULL,
	`pricing_status` text DEFAULT 'pending' NOT NULL,
	`pricing_basis` text,
	`meter_name` text,
	`product_name` text,
	`unit_of_measure` text,
	`quantity` real DEFAULT 1 NOT NULL,
	`unit_price_payg` real DEFAULT 0 NOT NULL,
	`monthly_payg` real DEFAULT 0 NOT NULL,
	`monthly_ri1y` real DEFAULT 0 NOT NULL,
	`monthly_ri3y` real DEFAULT 0 NOT NULL,
	`ri1y_eligible` integer DEFAULT 0 NOT NULL,
	`ri3y_eligible` integer DEFAULT 0 NOT NULL,
	`ri1y_type` text,
	`ri3y_type` text,
	`monitor_metric_name` text,
	`monitor_metric_value` real,
	`monitor_metric_unit` text,
	`is_overridden` integer DEFAULT 0 NOT NULL,
	`override_monthly_payg` real,
	`override_quantity` real,
	`override_notes` text,
	`override_updated_by_name` text,
	`raw_retail_items_json` text,
	FOREIGN KEY (`snapshot_id`) REFERENCES `snapshots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_snapshot_resources_snapshot` ON `snapshot_resources` (`snapshot_id`);--> statement-breakpoint
CREATE INDEX `idx_snapshot_resources_status` ON `snapshot_resources` (`snapshot_id`,`pricing_status`);--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`team_id` text,
	`cloud_provider` text DEFAULT 'azure' NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`currency_code` text DEFAULT 'USD' NOT NULL,
	`hours_per_month` real DEFAULT 730 NOT NULL,
	`subscription_count` integer DEFAULT 0 NOT NULL,
	`resource_count` integer DEFAULT 0 NOT NULL,
	`priced_count` integer DEFAULT 0 NOT NULL,
	`estimated_count` integer DEFAULT 0 NOT NULL,
	`unmapped_count` integer DEFAULT 0 NOT NULL,
	`free_count` integer DEFAULT 0 NOT NULL,
	`total_monthly_payg` real DEFAULT 0 NOT NULL,
	`total_monthly_ri1y` real DEFAULT 0 NOT NULL,
	`total_monthly_ri3y` real DEFAULT 0 NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_snapshots_owner_created` ON `snapshots` (`owner_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_snapshots_team_created` ON `snapshots` (`team_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `team_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`invited_by_user_id` text NOT NULL,
	`token` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_invitations_token_unique` ON `team_invitations` (`token`);--> statement-breakpoint
CREATE INDEX `idx_team_invitations_team_status` ON `team_invitations` (`team_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_team_invitations_email_status` ON `team_invitations` (`email`,`status`);--> statement-breakpoint
CREATE TABLE `team_members` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`joined_at` text NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_team_members_team_user` ON `team_members` (`team_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_team_members_user` ON `team_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `teams` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`brand_customer_name` text,
	`brand_prepared_by` text,
	`brand_logo_data_url` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teams_slug_unique` ON `teams` (`slug`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`customer_name` text DEFAULT '' NOT NULL,
	`prepared_by` text DEFAULT '' NOT NULL,
	`currency_code` text DEFAULT 'USD' NOT NULL,
	`hours_per_month` real DEFAULT 730 NOT NULL,
	`logo_data_url` text,
	`azure_tenant_id` text,
	`azure_client_id` text,
	`azure_client_secret_enc` text,
	`azure_subscription_ids` text DEFAULT '[]' NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_verification_identifier` ON `verification` (`identifier`);