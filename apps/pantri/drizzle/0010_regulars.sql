CREATE TABLE `regular_items` (
	`id` text PRIMARY KEY NOT NULL,
	`pantry_id` text NOT NULL,
	`name` text NOT NULL,
	`frequency` text DEFAULT 'every' NOT NULL,
	`status` text DEFAULT 'needed' NOT NULL,
	`last_bought_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`pantry_id`) REFERENCES `pantries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `regular_items_pantry_id_idx` ON `regular_items` (`pantry_id`);--> statement-breakpoint
ALTER TABLE `pantries` ADD `regulars_fresh_start_at` integer;