CREATE TABLE `recipe_charts` (
	`recipe_id` text PRIMARY KEY NOT NULL,
	`source_key` text NOT NULL,
	`plan` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade
);
