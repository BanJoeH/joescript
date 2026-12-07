CREATE TABLE `rules` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`categories` text DEFAULT '[]' NOT NULL,
	`pattern` text,
	`exclude_pattern` text,
	`case_insensitive` integer DEFAULT false NOT NULL,
	`monthly_target_pence` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rules_kind_order_idx` ON `rules` (`kind`,`sort_order`);