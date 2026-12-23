# Architecture

How the pieces of RyanBakes fit together: where content comes from, how it gets typed, fetched,
cached and rendered, and how edits in the Studio reach the live site.

Core principle:

> Sanity is the source of truth. Types are generated from it. The website consumes them defensively.

---

## Repository layout

```text
.
├── apps/
│   ├── cms/                    Sanity Studio
│   │   ├── schemas/
│   │   │   ├── documents/      recipe, unit, vessel, ingredientWeight, page, siteConfig, recipesPage, tagsPage, aboutPage, navItem
│   │   │   ├── objects/        ingredient, step, portableText, images, links, ...
│   │   │   ├── components/     custom Studio inputs
│   │   │   └── index.ts        registers every type
│   │   ├── helpers/            validation rules and Portable Text helpers
│   │   ├── structure.ts        desk layout (Recipes, Pages, Settings)
│   │   ├── singletons.ts       the one-of-a-kind documents and their fixed IDs
│   │   ├── presentation/       which pages show which documents, for the Presentation tool
│   │   ├── scripts/            one-off Studio tasks (the Vercel preview bypass secret, unit scaling fields)
│   │   ├── sanity.config.ts    plugins: structure, vision, presentation, dashboard; singleton rules
│   │   └── sanity.cli.ts       project ID, dataset, TypeGen config
│   └── website/                Next.js App Router site
│       ├── app/                routes; route-only components live in app/<route>/features/
│       ├── components/
│       │   ├── ui/             small reusable pieces (image, fraction, tag, portable-text, ...)
│       │   ├── features/       larger shared sections (content blocks, baker's percentage, ...)
│       │   ├── menu/           main navigation (header)
│       │   └── footer/         site footer with the same links as the menu
│       ├── queries/
│       │   ├── live/           GROQ through sanityFetch: cache-tagged, draft-aware
│       │   └── static/         GROQ through the plain client: slug and tag lists
│       ├── shared/
│       │   ├── config/         Zod env schema, validated client and server env
│       │   └── lib/            Sanity client, defineLive setup and image URL helpers
│       ├── helpers/            pure functions (throwError, page metadata, structured data, ...)
│       ├── hooks/              small client-side React hooks
│       ├── styles/             global.css and variables.css
│       ├── types/              hand-written types that are not Sanity's (Keyed, ...)
│       ├── scripts/            validate-env.ts
│       └── flags.ts            Vercel feature flags
├── packages/
│   ├── recipe-scaling/         pure functions for amounts: parsing, fractions, scaling, rounding,
│   │                           the spoon and cup ladder, pan geometry and baker's percentages
│   └── sanity-types/           generated sanity.types.ts (gitignored)
├── docs/                       content model and deployment guides
└── .agents/ .claude/           vendored AI agent skills (see AGENTS.md)
```

The website imports through path aliases defined in `apps/website/tsconfig.json`: `@apps/*`,
`@components/*`, `@helpers/*`, `@hooks/*`, `@queries/*`, `@shared/*` and `@t/*` (for `types/`).

---

## Content flow

```text
apps/cms/schemas  ──sanity schema extract──▶  apps/cms/schema.json
                                                      │
                                         sanity typegen generate
                                                      ▼
                               packages/sanity-types/sanity.types.ts
                                                      │
                        import type { Recipe } from "@ryan-bakes/sanity-types"
                                                      ▼
            apps/website/queries ──GROQ──▶ Sanity Content Lake ──▶ server components ──▶ HTML
```

1. **Schema.** Content types live in `apps/cms/schemas` and use `defineType`, `defineField` and
   `defineArrayMember`. Validation lives only there. See [`docs/content-model.md`](./docs/content-model.md).
2. **Types.** `pnpm typegen` extracts the schema and runs Sanity TypeGen. The output is generated,
   gitignored and never edited by hand. The website build runs it in `prebuild`.
3. **Queries.** Every GROQ query lives in `apps/website/queries`, one exported function per file.
   Components never build GROQ.
4. **Rendering.** Pages are server components. Only a few leaf components are client components
   (`bake-mode-toggle`, `disable-draft-mode`). The `Image` component is a server component that
   renders `next-sanity`'s image component. No Sanity client runs in the browser.

### Recipe amounts and scaling

`packages/recipe-scaling` holds the pure functions both apps use for ingredient amounts: the amount
grammar (Studio's amount warning and the website read amounts the same way), decimal-to-fraction
text, and the scaling core (per-ingredient behaviour, rounding by unit, the teaspoon/tablespoon/cup
ladder, pan area and volume, and baker's percentage math). It has no dependencies and ships
TypeScript source, so the website lists it in `transpilePackages`. Tests sit next to each module and
run with `pnpm test`.

### Two kinds of queries

| Folder            | Fetches with                                    | Used for                                                       |
| ----------------- | ----------------------------------------------- | -------------------------------------------------------------- |
| `queries/live/`   | `sanityFetch` from `defineLive` (`next-sanity`) | Page content. Cache-tagged, live-updating, draft-aware         |
| `queries/static/` | `sanityClient.fetch`                            | Lists for `generateStaticParams`, at build time                |

The client (`shared/lib/sanity.ts`) uses the CDN, the `published` perspective, a pinned
`apiVersion`, and stega encoding pointed at the Studio URL so the Presentation tool can map rendered
text back to fields.

### Routes

| Route                       | Source                                                                     |
| --------------------------- | -------------------------------------------------------------------------- |
| `/`                         | `siteConfig` tagline and description, the content blocks of the `page` referenced by `siteConfig.homepage`, then the most used tags |
| `/recipe`                   | `recipesPage` singleton: featured recipe and secondary featured recipes    |
| `/recipe/[slug]`            | One `recipe`; prebuilt for every slug via `generateStaticParams`           |
| `/recipe/[slug]/share-image` | 1200x630 PNG title card (`ImageResponse`); the sharing image of a recipe with no photo; prebuilt for every slug |
| `/tags`                     | `tagsPage` intro and featured tags, then every distinct tag with its recipe count |
| `/tags/[slug]`              | Recipes with that tag; prebuilt for every tag; 404 when no recipe uses it  |
| `/about`                    | `aboutPage` singleton: title, optional photo and body; 404 until it is published |
| `/sitemap.xml`              | `app/sitemap.ts`: home, `/recipe`, `/tags`, `/about` once published and not hidden from search engines, every recipe not hidden from search engines, every tag page with a recipe not hidden |
| `/robots.txt`               | `app/robots.ts`: allow all but `/api/` and `/studio`, and link the sitemap |
| `/studio`                   | Redirect to `NEXT_PUBLIC_SANITY_STUDIO_URL`                                |
| `/api/revalidate`           | Sanity webhook target (below)                                              |
| `/api/draft-mode/enable`    | Turns on draft mode for the Presentation tool                              |
| `/api/draft-mode/disable`   | Turns it off                                                               |
| `/.well-known/vercel/flags` | Flags discovery endpoint for the Vercel toolbar                            |

The root layout loads `siteConfig` (through `shared/lib/site-info.ts`) for the page title template
(`<page> | <site title>`) and `<html lang>`, renders a skip
link and the main navigation, wraps every page in the one `<main id="main-content">` landmark, and
mounts `<SanityLive />`. Pages don't render their own `<main>`. Each page has exactly one `<h1>`, its
title; the site name in the navigation is a paragraph.

### Search engines and sharing

- **Metadata.** Every page returns `buildPageMetadata` (`helpers/page-metadata.ts`) from
  `generateMetadata`: title, description, canonical URL on `NEXT_PUBLIC_BASE_URL`, Open Graph (site
  name, locale, type) and a Twitter card. Recipes use the type `article`, their sharing image and
  description (falling back to the main picture and description), and `noindex, nofollow` when
  "Hide from search engines" is on. A tag page gets `noindex, nofollow` when every recipe on it is
  hidden that way.
- **Title card.** A recipe with no sharing image and no picture shares a generated card instead:
  the title in EB Garamond on the enamel blue, the site name in the jade accent and the site's host
  ([example](./docs/images/title-card.png)). `app/recipe/[slug]/share-image/route.tsx` draws it with
  Next.js's `ImageResponse` from `title-card.tsx` (inline styles with the palette's literal values,
  since Satori can't read CSS variables) and the font files in `apps/website/assets/fonts` (latin
  subsets from Fontsource, OFL). It reads the recipe through the same tagged query as the page, so
  it refreshes when the recipe is published. The page links it with a `?v=` fingerprint of the
  title (`helpers/share-card.ts`), so sites that cache shared images by URL pick up a rename. The
  `Recipe` JSON-LD leaves the card out: Google wants photos of the dish there.
- **Structured data.** `helpers/structured-data/` builds schema.org JSON-LD and
  `components/ui/json-ld` renders it inline. Recipe pages get a `Recipe` (ingredients as shown on the
  page, steps as `HowToStep` linking to `#step-N`, times as ISO 8601 durations, yield, keywords from
  tags, images in 16x9, 4x3 and 1x1) and a `BreadcrumbList`; tag pages and the About page a
  `BreadcrumbList`; the home page a `WebSite`. Check a page with Google's Rich Results Test.
- **Sitemap and robots.** `app/sitemap.ts` and `app/robots.ts`. The sitemap queries are tagged `recipe`
  and `aboutPage`, so publishing a recipe or the About page refreshes it.
- **About page links.** Once the About page is published, the footer links to it automatically unless a
  navigation item already does. To show it in the header menu too, add a navigation item that points
  to it.

---

## Caching and revalidation

Live queries tag their results. When a document is published, a Sanity webhook POSTs it to
`/api/revalidate`. The route checks the `sanity-webhook-signature` header against
`SANITY_REVALIDATE_SECRET`, maps the document to tags, and calls `revalidateTag` for each one:

| Published `_type` | Tags revalidated                                                                  |
| ----------------- | --------------------------------------------------------------------------------- |
| `recipe`          | `recipe`, `recipesPage`, `tagsPage`, `recipe:<id>`, `recipe:<slug>`, `tag:<tag>`  |
| `page`            | `page`, `page:<id>`                                                               |
| `recipesPage`     | `recipesPage`, `page:<id>`                                                        |
| `tagsPage`        | `tagsPage`, `page:<id>`                                                           |
| `siteConfig`      | `siteConfig`, `siteConfig:<id>`                                                   |
| `aboutPage`       | `aboutPage`, `page:<id>`                                                          |
| `navItem`         | `navItem`                                                                         |
| `unit`            | `unit`                                                                            |
| `vessel`          | `vessel`                                                                          |
| `ingredientWeight`| `ingredientWeight`                                                                |

The webhook projection must include `_id`, `_type`, `slug` and `tags`. When you add a query, give it
tags that this map already revalidates, or extend the map in the same change.

`queries/static/` results carry no tags, so they only change on the next build.

---

## Draft mode and visual editing

Open **Presentation** in the Studio to edit with the site beside you. It loads the website in an
iframe and calls `/api/draft-mode/enable` on whichever origin it shows, which checks the
Presentation secret and uses `SANITY_VIEWER_TOKEN` to read drafts. While draft mode is on:

- `sanityFetch` reads the perspective Presentation picked (drafts by default) and turns on stega, so
  rendered text carries invisible markers that map it back to its field. `<VisualEditing />` draws
  the click-to-edit overlays from them.
- `<SanityLive />` subscribes with the viewer token, and `shared/lib/live-action.ts` refreshes the
  page as drafts change, so edits show while you type. Pages render on demand in draft mode, so a
  recipe that was never published still previews.
- Outside Presentation, a button to leave draft mode shows, and the Vercel toolbar is shown.

Without the draft-mode cookie, pages read published content only, with no stega, overlays or viewer
token. `<SanityLive />` still runs for every visitor, but only to keep published pages fresh:
`live-action.ts` expires the cache tags of a published change (`updateTag`), so the next request
renders it within seconds.

`apps/cms/presentation/resolve.ts` tells Presentation which document a route shows
(`mainDocuments`: a recipe by slug, the Recipes, Tags and About singletons, the homepage `page`) and
where a document appears (`locations`: the "Used on" banner in the document form). Keep it in step
with the routes above.

The Studio opens `https://ryan-bakes.com` (`http://localhost:3000` under `sanity dev`). It also allows
every Vercel preview of the project (`https://ryan-bakes-*-ryan-blackmans-projects.vercel.app`): paste
a preview URL into the Presentation address bar to edit against that branch's code. Two things make
previews work:

- **Vercel Authentication.** Previews need a Vercel sign-in, which a Studio iframe can't do. Presentation
  reads a Vercel "Protection Bypass for Automation" secret from a private document and adds it to the
  preview URL, so Vercel sets a bypass cookie. Store the secret with `pnpm --filter cms preview:bypass`
  (`apps/cms/scripts/set-vercel-protection-bypass.ts`, which doesn't echo the secret;
  `preview:bypass:remove` deletes it).
- **CORS.** `<SanityLive />` in the browser calls the Sanity API from the site's origin, so that origin
  must be in the project's CORS origins. The browser sends the viewer token as a header, not a cookie,
  so a broad entry such as `https://*.vercel.app` must not allow credentials.

**Stega and logic.** In draft mode, strings from Sanity are not equal to their plain values. Clean
them with `stegaClean` before comparing them, building URLs or keys from them, or putting them in
`<head>` or JSON-LD (`helpers/tag-href.ts`, the unit `display` check and the recipe JSON-LD do).
Render text uncleaned so the overlays keep working.

---

## Images

Sanity images are stored as `imageWithAlt` or `inlineImage`. Render them with the `Image` component
in `components/ui/image`. It wraps `Image` from `next-sanity/image`, which builds a `srcset` on the
Sanity image CDN (`cdn.sanity.io`) with `auto=format` (AVIF or WebP when the browser supports it) and
applies the crop and hotspot set in the Studio. Images never go through Vercel's image optimizer.

- Pass the display `width` and the `aspectRatio`; the CDN crops to that ratio around the hotspot.
- Pass `sizes` when the rendered width differs from `width`, and `preload` only on the image that is
  likely the page's largest contentful paint (the recipe hero and the featured recipe).
- Alt text comes from the image's `alt` field, or is empty when `emptyAlt` is set.
- A recipe's `picture` is optional, so a recipe can go up before it has been made. Without one, the
  recipe page shows the title band on its own (no photo area), recipe cards and featured recipes show
  `components/ui/image-placeholder` in the photo's place, and the metadata and JSON-LD leave the image
  out (a text-only `summary` Twitter card; Google needs a photo before it shows a recipe in its recipe
  results).

For a plain URL, such as an Open Graph image, use `urlForImage` or `socialImageUrl` from
`shared/lib/image.ts`. They use `@sanity/image-url`, so the parameters are the CDN's real ones (`w`,
`h`, `fit`, `fm`, `q`). Every caller checks that `asset` exists first.

---

## Environment

`shared/config/env.schema.ts` defines two Zod schemas: client (`NEXT_PUBLIC_*`) and server.
`env.client.ts` and `env.server.ts` parse `process.env` when imported, and `scripts/validate-env.ts`
runs both before `dev` and `build`. A missing or malformed value stops the process. The full list is
in the README.

---

## Styling

Global styles and design tokens are in `styles/global.css` and `styles/variables.css`. Components use
CSS Modules next to the component (`foo.module.css`). There is no CSS framework.

`variables.css` holds the colors (soft neutral surfaces, enamel blue as the brand colour, jade as
the accent), a spacing scale (`--space-1` to `--space-7`), a type scale (`--font-size-*`), the font
stacks, and the shared card look (`--surface`, `--border`, `--radius`, `--card-shadow`). Headings use
`--font-serif` (EB Garamond) and everything else `--font-sans` (Source Sans 3). Both are self-hosted by
`next/font/google` in `app/layout.tsx`, so pages make no font requests to Google.
`global.css` sets the heading sizes, section spacing and the page column (`--max-content-width`),
which the header, content and footer share. Recipe cards (`components/ui/card`) and featured recipes
lay out in a responsive grid; their title link covers the whole card. Data tables share
`components/ui/table/table.module.css`.

---

## Design principles

1. **Schema is truth.** Fix the schema, not the consumer.
2. **Generated types are authoritative.** Never hand-write or mirror a Sanity type.
3. **The UI is defensive.** Every optional field is guarded or has a fallback.
4. **Builds fail loudly.** Invalid env, schema drift or type errors stop the build.
5. **Generated code is never edited.**

### Common failure modes

- Reading `slug.current`, `asset` or a reference without checking it exists
- Passing `undefined` into Portable Text
- Adding a query whose cache tags the webhook never revalidates
- Changing the schema without running `pnpm typegen`, or without redeploying the Studio
