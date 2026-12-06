-- Default rules, from the analysis done before Ledger existed. All editable in
-- the app. Commitment rules are checked first, then flexible groups in order
-- (first match wins); watch-list rules are independent.
INSERT INTO `rules` (`id`, `kind`, `name`, `sort_order`, `categories`, `pattern`, `exclude_pattern`, `case_insensitive`, `created_at`, `updated_at`)
VALUES
  ('seed-commit-bills', 'commitment', 'Bills', 0, '["Bills"]', NULL, NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-commit-payees', 'commitment', 'Childcare and family', 1, '[]', '^(Tax Free Childcare|Nicola Porter)$', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-deliveroo', 'group', 'Deliveroo', 0, '[]', 'Deliveroo', NULL, 1, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-amazon', 'group', 'Amazon', 1, '[]', '^Amazon', 'Amazon Prime', 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-groceries', 'group', 'Groceries', 2, '["Groceries"]', NULL, 'Monmouth', 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-eating-out', 'group', 'Eating out & coffee', 3, '["Eating out", "Coffee"]', 'Monmouth', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-fuel', 'group', 'Fuel', 4, '[]', 'Shell|\bBP\b|Petrol|Esso|Texaco', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-trains', 'group', 'Trains & TfL', 5, '[]', 'Trainline|Transport for London', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-group-shopping', 'group', 'Other shopping', 6, '["Shopping"]', NULL, NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-deliveroo', 'watch', 'Deliveroo', 0, '[]', 'Deliveroo', NULL, 1, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-amazon', 'watch', 'Amazon orders', 1, '[]', '^Amazon', 'Amazon Prime', 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-coffee', 'watch', 'Coffee shops', 2, '["Coffee"]', 'Fred & Ginger', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-monmouth', 'watch', 'Monmouth coffee beans', 3, '[]', 'Monmouth', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-energy', 'watch', 'Energy', 4, '[]', 'Octopus', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-insurance', 'watch', 'Insurance', 5, '[]', 'Liverpool Victoria|Admiral|Policy Expert|Homeserve', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer)),
  ('seed-watch-subscriptions', 'watch', 'Subscriptions', 6, '[]', 'Spotify|YouTube|Netflix|Disney|Amazon Prime|Jagex', NULL, 0, cast(unixepoch('subsecond') * 1000 as integer), cast(unixepoch('subsecond') * 1000 as integer));
