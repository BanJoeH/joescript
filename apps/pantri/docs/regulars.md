# Regulars

Things the household buys most shops that aren't part of a recipe: milk, bread, dishwasher tablets.

## The problem

They used to live in a recipe called "Usual suspects". Before each shop it went back on the menu with every item. Someone then went through and ticked off what wasn't needed this week. That tick meant "don't need", but on the menu and in the shop a tick means "bought". Monthly things (bin bags, dishwasher tablets) were ticked off nearly every week.

## What Regulars does instead

One built-in list per pantry. It lives with the Menu, not with the recipes, and it is never added to the menu.

### Items

- **Names only.** "Milk", not "2 pints of milk". The amount is decided in the shop. When a recipe also needs milk, the row in the shop shows the recipe's amount, and its sources say it's a regular too.
- **Every shop** or **Now and then.** An every-shop item starts each shop as needed. A now-and-then item starts as *maybe*: it's not on the list unless someone adds it. It shows when it was last bought ("bought 5 weeks ago"), which the app knows from the ticks.

### Each item's state for this shop

A tick only ever means bought, here as everywhere else in Pantri. The check uses buttons, the same on the Menu and in the shop:

| State | Menu (the check) | In the shop |
|---|---|---|
| Needed | A saffron dot, **⊖** not needed | A normal row in its aisle, **⊖** next to the tick |
| Maybe | Faded, with when it was last bought. **+** adds it, **×** dismisses it | The same, at the end of its aisle |
| Skipped | Faded, "Not this shop". **+** adds it back | Hidden |
| Bought | Ticked and struck through | Ticked off, as usual |

Ticking a regular as bought in the shop records when it was last bought.

### The check

The check can happen before the shop (planning, or an online order) or in the shop itself. Both are the same states, synced between phones, so it can start at home and finish in the aisles.

- On the Menu, the Regulars section lists every item with its buttons.
- In the shop, regulars sit in their aisles with everything else.

### Start fresh

The list is reset by hand, never on a timer.

- **Start fresh** puts every item back to how it starts a shop: every-shop items to needed, now-and-then items to maybe.
- It's at the top of the Regulars section on the Menu, and on the In the shop page.
- It resets both phones. An Undo toast puts the states back if tapped by mistake.
- A line under the heading says when it was last done ("Fresh start Thu 12 Dec").
- If it's been more than three days and some regulars are still marked bought, that line becomes a nudge ("Start fresh for this shop?"). Nothing resets on its own.
- If any regular was bought today, Start fresh asks first, since that's likely the middle of a shop.

### Adding and changing items

- Add an item from the Regulars section. It starts as every shop and needed.
- An item's menu switches it between every shop and now and then, or removes it.
- A one-off item still goes in Odd bits, as before.

### Moving over from Usual suspects

When Regulars is empty, it offers to copy the items from a pinned recipe. Everything comes over as every shop. Monthly ones are then switched to now and then, one tap each. The recipe itself isn't touched: delete it when you're happy with the list.

## How it's built

- **Table** `regular_items`: `name`, `frequency` (`every` | `sometimes`), `status` (`needed` | `maybe` | `skipped` | `bought`), `last_bought_at`.
- **Pantry column** `regulars_fresh_start_at`.
- **Actions** on the Menu route (`/:pantryId/shopping`): `add-regular`, `remove-regular`, `set-regular-status`, `set-regular-frequency`, `regulars-fresh-start`, `restore-regulars` (Undo), `copy-regulars-from-recipe`.
- **In the shop**, the existing `toggle` (by name) also ticks needed regulars of that name, so a row shared with a recipe ticks both.
- **Offline**: regulars are part of the on-device shopping snapshot, and every action above goes through the same outbox as the rest of the list. A change made with no signal in the shop shows at once and syncs later.

## Not in this first version

- Ordering the check by how often an item is skipped.
- Showing during the check that a recipe on the menu needs the same thing.
