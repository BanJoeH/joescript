# Regulars

Things the household buys most shops that aren't part of a recipe: milk, bread, dishwasher tablets.

## The problem

They used to live in a recipe called "Usual suspects". It had to go back on the menu before every shop, and the monthly things in it (bin bags, dishwasher tablets) were ticked off nearly every week.

## What Regulars does instead

Regulars is a Usual suspects that never leaves the Menu. It works like a recipe row, so there's little new to learn.

- **Always on the Menu.** Tap to expand. It says how many are left to buy, like a recipe.
- **A tick means dealt with**, bought or not needed, the same as everywhere else. Tick off what you don't need before the shop, and the rest in the shop.
- **↺ under "Got it" unticks them all** for the next shop: the same reset button recipes have. An Undo toast covers a slip.
- **Names only.** "Milk", not "2 pints". The amount is decided in the shop. When a recipe also needs milk, it's one row in the shop.

### Sometimes

Monthly things sit on a **Sometimes** shelf inside Regulars, not on the list.

- **+** puts one on this shop's list, where it ticks like any other regular.
- Each shows when it was last bought ("Bought 5 weeks ago").
- ↺ puts it back on the shelf.
- An item's ⋯ menu moves it between Regulars and Sometimes, or removes it.

In the shop, regulars are ordinary rows. Sometimes items that weren't added don't show.

### Moving over from Usual suspects

When Regulars is empty, it offers to copy the items from a pinned recipe. Move the monthly ones to Sometimes, then delete the recipe when you're happy.

## How it's built

- **Table** `regular_items`: `name`, `frequency` (`every` for Regulars, `sometimes` for the shelf), `status` (`needed` to buy, `bought` ticked off, `maybe` on the shelf), `last_bought_at`. `skipped` came from an earlier version and is no longer set; it reads as on the shelf.
- **Pantry column** `regulars_fresh_start_at`: when ↺ was last used. Recorded, not shown.
- **Actions** on the Menu route (`/:pantryId/shopping`): `add-regular`, `remove-regular`, `set-regular-status`, `set-regular-frequency`, `regulars-fresh-start` (↺), `restore-regulars` (Undo), `copy-regulars-from-recipe`.
- **In the shop**, the existing `toggle` (by name) also ticks regulars of that name, and Untick all unticks them.
- **Offline**: regulars are part of the on-device shopping snapshot, and every action above goes through the same outbox as the rest of the list.
