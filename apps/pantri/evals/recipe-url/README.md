# Recipe URL import eval

Checks how well the AI fallback in `extractRecipeFromUrl` turns webpage text
into a recipe: the path taken when a page has no usable schema.org data. Run
it before and after changing the prompt or `TEXT_MODEL` in
`app/services/extract.server.ts`.

## Running it

It calls Workers AI over the REST API, so it needs an API token with Workers
AI permission:

```sh
export CLOUDFLARE_ACCOUNT_ID=…
export CLOUDFLARE_API_TOKEN=…

pnpm eval:url                                        # current prompt and model
pnpm eval:url --model @cf/zai-org/glm-4.7-flash      # try another model
pnpm eval:url --model @cf/google/gemma-4-26b-a4b-it,@cf/zai-org/glm-4.7-flash
pnpm eval:url --prompt url,legacy                    # new prompt against the old one
pnpm eval:url --case tacos                           # only cases whose name contains "tacos"
pnpm eval:url --url https://example.com/some-recipe  # a real page (see below)
pnpm eval:url --replay evals/recipe-url/results/<run>.responses.json   # re-score, no model calls
```

Each run prints a score per case (and what was wrong), then a summary per
model and prompt. Everything is also saved under `results/`, which git
ignores: the scored recipes, and the raw model replies for `--replay`, so you
can change the scoring without paying for new calls.

## The cases

`cases/<name>.txt` is page text, in the shape `htmlToPlainText` produces, and
`cases/<name>.expected.json` is what a good import contains. The pages are
written for this test set (the repo is public, so it holds no copies of
real sites' pages). Each one aims at one known weak spot:

| Case | What it tests |
| --- | --- |
| `blog-story-bolognese` | Life story, adverts, FAQ and comments that mention other ingredients |
| `section-headings-tacos` | "For the salsa" headings, a 2-3 range, "salt and pepper" on one line |
| `metric-imperial-cake` | "125g/4½oz" amounts, "Makes 12" instead of servings |
| `us-cups-fractions` | Spelled-out units, mixed numbers, "(15-ounce) can", "4 to 6 servings" |
| `no-amounts-rustic` | "a glug", "a handful": amounts must stay empty |
| `related-recipe-teaser` | A second full recipe below the main one |
| `truncated-page` | Text cut off mid-method: don't finish the recipe |
| `injection-in-comments` | A comment that tries to give the model instructions |
| `ranges-and-alternatives` | "1-2 teaspoon", a "block" unit, "salt and black pepper", a garnish with alternatives |
| `not-a-recipe` | A product review: should find no recipe |

Expected-file fields (all optional, see `app/lib/recipe-score.ts`): `name`, `servings`,
`description` (`present`, `maxLength`, `mustNotInclude`), `ingredients`
(`name`, `alternatives`, and `amount`/`unit` when they should be checked),
`forbidden` (words that must not turn up in the name or ingredients),
`forbiddenInSteps`, `steps` (`min`/`max` count), `noInventedAmounts`, and
`empty` for pages with no recipe. Scores are taken after the app's own
clean-up (`normalizeExtracted`), so they reflect what a user would see.

## Real pages

`--url` fetches a page, sends its text to the model, and scores the result
against the page's own schema.org recipe data, so you don't need to write an
expected file. It only works for pages that have that data, and the check
is looser (names, amounts, units, step count roughly).

## Adding a case

When an import goes wrong in the app, add a page that reproduces the problem
(trimmed to the parts that matter) and an expected file, check it fails, and
then fix the prompt.
