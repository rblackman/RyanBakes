# Content model

All content types are defined in `apps/cms/schemas` and registered in `apps/cms/schemas/index.ts`.
The schema is the source of truth: the website's types are generated from it (`pnpm typegen`), never
written by hand. This page is a map; the schema files are the detail.

Required fields are enforced by Studio validation only. Documents created before a rule existed, and
drafts, can still be missing them, so the generated types mark almost everything optional and the
website guards every field.

## Studio layout

`apps/cms/structure.ts` groups the desk into:

- **Recipes**: All recipes (A to Z), Recently updated, and Recipes by tag (one list per tag in use,
  read live from the dataset, handy for reusing existing tags)
- **Pages**: Recipes Page, Tags Page and About Page (singletons), and Other pages (`page`, including the homepage)
- **Settings**: Global Settings (`siteConfig` singleton), Navigation (`navItem`), Units of measure (`unit`),
  Pans and pots (`vessel`)

Singletons are listed in `apps/cms/singletons.ts` and opened by fixed document IDs: `siteConfig`,
`tagsPage`, `recipesPage` and `aboutPage`. The website finds the first three through the
`SITE_CONFIG_KEY`, `TAGS_PAGE_KEY` and `RECIPES_PAGE_KEY` environment variables, and the About page by
its fixed ID (`aboutPageId` in `apps/website/queries/live/getAboutPage.ts`). `sanity.config.ts` hides
them from "Create new" and removes the duplicate and delete actions, so a second copy cannot be made
by accident.

The recipe editor has five tabs: Recipe (title, slug, picture, commentary, times, servings, original
recipe, tags), Ingredients, Steps, Scaling, and Search and sharing.

The Studio also has Vision (GROQ playground), the Presentation tool (live preview of the website in
draft mode) and a Dashboard.

## Documents

| Type          | Purpose                                     | Key fields                                                                                                                                  |
| ------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `recipe`      | A recipe page at `/recipe/[slug]`           | `title`, `slug`, `picture`, `commentary`, `preheat` (°F), `bakeTime` and `totalTime` (minutes), `serves`, optional `source` (`author`, `url`: the original recipe, credited on the page), `ingredients[]`, `steps[]`, `tags[]`, `showBakerPercentage`; Scaling group: optional `scaling` (off by default; see Recipe scaling below); SEO group: `description`, optional `ogDescription` and `openGraphImage` (fall back to `description` and `picture`; with neither image the page shares a generated title card), `disallowRobots` |
| `ingredientWeight` | A shared weight for one ingredient, for grams and cups conversions | `name`, `aliases[]`, `gramsPerCup` or `gramsEach` (+ `eachLabel`), the source's own `volume` and `gramsMin`/`gramsMax`, `source` (`name`, `url`, `importedAt`), `keepOnImport`, `notes` |
| `unit`        | A unit of measure referenced by ingredients | `name`, `abbreviation`, `system` (Imperial/Metric), `type` (Volume/Weight), `display` (Fraction/Decimal), `noUnit`, `noCount`; Scaling fieldset: `kind` (weight, volume, count, none), `milliliters` (volume units on the tsp/Tbsp/cup ladder), `grams` (weight units; optional for g, oz, lb and kg), `rounding` |
| `vessel`      | A pan, pot or other vessel recipes scale between | `name`, `slug`, `kind`, `shape` (round/rectangle), `diameter` or `length` and `width`, optional bottom size (sloped sides), `depth`, `capacity` (quarts), `maxFill` (%), `owned` (how many), `notes`. Sizes in inches |
| `siteConfig`  | Global settings (singleton)                 | `title`, `tagline` and `description` (homepage hero and default meta description), `url`, `lang`, `mainNav[]` (refs to `navItem`), `homepage` (ref to `page`) |
| `page`        | A general content page; the homepage is one | `title`, `slug`, `content[]` (`inlineImage`, `textSection`, `recipePreview`). On the homepage the blocks render below the `siteConfig` tagline |
| `recipesPage` | Content for `/recipe` (singleton)           | `title`, `intro`, `featuredRecipe` (ref), `secondaryFeatured[]` (2 to 6 recipe refs)                                                        |
| `tagsPage`    | Content for `/tags` (singleton)             | `title`, `intro`, `featuredTag`, `secondaryFeature[]` (2 to 6 tag strings). Featured tags must match a recipe tag exactly or they are skipped |
| `aboutPage`   | Content for `/about` (singleton)            | `title`, optional `photo` (`imageWithAlt`), `body` (`portableText`); SEO group: optional `description` (falls back to the start of the body), `ogDescription`, `openGraphImage` (falls back to the photo) and `disallowRobots`. `/about` returns 404 until it is published |
| `navItem`     | One entry in the main navigation            | `name`, `page` (ref to `page`, `tagsPage`, `recipesPage` or `aboutPage`)                                                                    |

Recipe pages also describe the recipe to search engines as schema.org `Recipe` structured data, built
from these fields: `title`, `description`, `picture`, `totalTime` and `bakeTime` (prep time is the
difference), `serves`, `tags` (as keywords), `ingredients` (as the page shows them) and `steps` (title
and text). Empty fields are left out, so filling in times, servings and a picture is what makes a
recipe eligible for Google's recipe results. The author is "Ryan Blackman" (`defaultAuthorName` in
`apps/website/shared/config/site-defaults.ts`), unless the recipe has an Original Recipe (`source`): then
the page shows "Original recipe by <author>" linked to the original, and the structured data names that
author and links the original as `isBasedOn`. "Hide from search engines" (`disallowRobots`) is separate:
it adds a noindex, nofollow robots tag and leaves the recipe out of the sitemap. A tag page whose
recipes all have it on is hidden the same way.

Tags are plain strings on each recipe, not documents. `/tags` and `/tags/[slug]` are built from the
distinct values across all recipes, so a tag exists only while a recipe uses it and matching is
exact (case and spelling).

`siteConfig.tagline` and `siteConfig.description` are optional. When empty, the website falls back to
the copy in `apps/website/shared/config/site-defaults.ts`.

### Editor checks

Shared validators live in `apps/cms/helpers/validation.ts`. Most are warnings, which never block
publishing, so older documents stay publishable:

- Portable Text that still contains "lorem ipsum" placeholder copy.
- A `tagsPage` featured or secondary tag that no recipe uses (checked live against the dataset).
- Ingredient `amount` that is not a number, fraction, range or word (for example `1,5` or `350g`).
- `serves` that is not a whole number or a low-high range.
- An ingredient not linked to any step, a bake time longer than the total time, an unusual preheat
  temperature, and descriptions longer than search engines or social sites show.
- A `unit` whose name another unit already uses, or with no scaling `kind` or `rounding`.
- With scaling on: a batch size that needs more pans than you own or would overfill the pot, a
  same-vessel recipe with no pot, batch volume or pot capacity, other pans sized against a missing base
  pan, a volume comparison with a pan that has no depth, an amount of `0` (use To taste), and step text
  that spells out an amount such as "300 g", which never scales.

One is an error: an ingredient's `usedInSteps` pointing at a step that does not exist, because the
website would silently drop that ingredient from the step.

## Objects

| Type                 | Used in                                   | Notes                                                                                                                         |
| -------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ingredient`         | `recipe.ingredients`                      | `name`, `amount` (a string such as `1 1/2` or `0.25`), `unit` (ref), `notes`, `usedInSteps[]` (1-based step numbers, picked with checkboxes), a `bakers` group for baker's math, and a `scaling` group (`behaviour` when the recipe has scaling on; `weight` (ref to an Ingredient weight), `gramsEach` and `gramsPerCup` always) |
| `step`               | `recipe.steps`                            | `title` and `content[]` of `textSection` and `inlineImage`                                                                    |
| `portableText`       | Commentary, intros, text sections         | Styles: normal, H2, H3, H4, quote. Marks: strong, em, `fraction`. Annotations: `externalLink`, `internalLink`                 |
| `simplePortableText` | Short rich text                           | No block styles. Marks: strong, em, code, `fraction`. Same annotations                                                        |
| `textSection`        | `page.content`, `step.content`            | Wraps one `portableText` field                                                                                                |
| `inlineImage`        | `page.content`, `step.content`            | Image with `alt`/`emptyAlt`, `size` (Small/Medium/Full), `position` (Left/Right/Block), optional `aspectRatio`                |
| `imageWithAlt`       | `recipe.picture`, `recipe.openGraphImage` | Image with `alt`, or `emptyAlt` for decorative images. Both recipe fields are optional; alt text is only checked once an image is set |
| `recipePreview`      | `page.content`                            | A card linking to a `recipe`; `large` switches to the featured layout                                                         |
| `externalLink`       | Portable Text annotation                  | `href`                                                                                                                        |
| `internalLink`       | Portable Text annotation                  | `reference` to a `page`, `recipe`, `tagsPage` or `recipesPage`, plus an optional `anchor`                                     |

### Ingredient amounts and units

`amount` is free text. The website shows it as a fraction when the referenced unit's `display` is
`Fraction`: `1/2` and `1 1/2` render as fractions, and decimals such as `0.25` are converted to the
nearest half, third, quarter, eighth or sixteenth (`apps/website/components/ui/fraction`). Units set
to `Decimal` show the amount as written.

### Recipe scaling

`recipe.scaling` lets readers pick a batch size or another pan. It is off (`enabled: false`) on every
recipe until turned on in the Scaling tab; the website shows no picker until then.

- `growth`: `addVessels` makes a bigger batch in more pans (2x pizza is two pans), `sameVessel` in the
  same pot, capped by the pot's capacity, `maxFill` and the recipe's `batchVolume` (quarts at 1x).
- `baseVessel`: the `vessel` the recipe is written for. `vesselOptions[]` are other pans, compared by
  `sizeBasis` (`area` or `volume`), each with an optional `factor` override and a `note`.
- `multipliers[]`: the batch sizes offered, from 1/2x, 1x, 1 1/2x, 2x and 3x.
- Each ingredient's `scaling.behaviour`: `linear` (default), `perVessel` (pan oil: follows pan count and
  bottom area), `fixed`, `startLow` (a range from about 75% of linear, for heat and strong spice) or
  `toTaste` (no amount). `gramsEach` adds a weight to scaled counts such as eggs.

On the website, the recipe page works out every batch and pan choice when it is built
(`buildScalingModel` in `packages/recipe-scaling/src/model`) and the picker above the ingredients switches between them in the
browser (`components/features/scaling`), saved in the address as `?scale=2&pan=<pan slug>`. Choices
that need more pans than you own, or would overfill the pot, aren't offered. Scaled amounts move along
the tsp, Tbsp and cup ladder, and a rounded count shows "about" with its weight when `gramsEach` is
set. The baker's table follows the choice, and the dough calculator under it starts from the choice
and keeps its edits to itself. Structured data always describes the recipe as written.

In the Studio, the Scaling tab shows a preview under the settings once scaling is on: pick any batch
and pan to see each ingredient's amount, the serving count and the notes as readers will, plus the
choices that won't be offered. It uses the same model as the website, with unpublished pan and unit
edits applied. Each amount also shows its grams and cups conversion, where it has one.

### Grams and cups

Every recipe page has a Measure switch (As written, Grams, Cups) when at least one ingredient converts
(`unitConversions` in `packages/recipe-scaling/src/model`). Weight units convert to grams by their
`grams` field or their name; cups and spoons convert to grams with the ingredient's
`scaling.gramsPerCup`, counts with `scaling.gramsEach`, and weights show as cups and spoons only with
`gramsPerCup`. A line's own `gramsPerCup` and `gramsEach` come first; anything it leaves empty comes
from the Ingredient weight its `scaling.weight` points at. A weight whose source gave a range
(`gramsMin` to `gramsMax`) converts at the midpoint and prints "about". Anything without the data stays
as written.

Ingredient weights are a shared list under Settings > Ingredient weights. Seed or refresh it with
`pnpm --filter cms weights:import --file <rows.json>` (a dry run unless given `--apply`; more than one
`--file` loads several sources). Each file is one source and its rows as written (`name`, `volume` such
as `1/2 cup` or `1 large`, `grams` such as `57` or `140 to 170`, optional `aliases`). Ids come from the
source and the name, so a second import updates in place; entries with `keepOnImport` on are left
alone. Add your own entries in the Studio with a source such as "My own scale". Keep chart files out of
the repository, and don't publish a chart as a page. The choice is kept in the browser
(`localStorage`), not the address, and applies on top of the batch and pan choice. Structured data and
the baker's table are unchanged.

The math lives in `packages/recipe-scaling`. `pnpm --filter cms units:scaling` fills in the unit
scaling fields on existing units, drafts included, without overwriting a value already set (a dry
run unless given `--apply`).

### Ingredients and steps

`usedInSteps` stores step numbers (1 is the first step). The Studio shows it as a list of the recipe's
steps with checkboxes (`schemas/components/step-picker-input.tsx`), and flags any number past the last
step. Because the link is by position, reordering, adding or removing steps changes which ingredients
show with each step; check the ingredients after doing that.

### Baker's math

When `bakers.includeInBakersMath` is on, the ingredient carries a `grams` weight (filled in from
`amount` by `schemas/components/autofill-grams-input.tsx` when you click into an empty grams field and
the ingredient's unit is grams), and flags for `isFlour` and `countsTowardHydration` with a
`hydrationFactor`. Recipes with `showBakerPercentage` on render a baker's percentage table from these
values.

## Changing the schema

1. Edit or add the type under `apps/cms/schemas` and register it in `schemas/index.ts`.
2. Run `pnpm typegen` and fix every type error it causes in the website.
3. If the website caches the type, update the tag map in `apps/website/app/api/revalidate/route.ts`
   so published changes revalidate (see `ARCHITECTURE.md`).
4. Run `pnpm ci:verify` and `pnpm build`.
5. Merging to `main` deploys the Studio automatically (`docs/deployment.md`). Editors keep using
   the old schema until that deploy finishes.
