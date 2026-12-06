-- Default accounts. Sources (which sheet tab fills which account) are created
-- at runtime from MONZO_SHEET_ID so the spreadsheet id never lives in the repo.
INSERT INTO `accounts` (`id`, `name`, `kind`, `owner_email`, `sort_order`, `created_at`, `updated_at`)
VALUES
  ('personal', 'Personal', 'personal', 'jch.harrison@gmail.com', 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('joint', 'Joint', 'joint', NULL, 1, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer));
