# Deployment and operations

How each part of RyanBakes is built, deployed and kept in sync. This page names settings and
secrets; it never contains their values.

## Website (Vercel)

- The Vercel project `ryan-bakes` is connected to this repository through Vercel's GitHub
  integration. There is no deploy workflow in `.github/`.
- Pushes to `main` build and deploy to production: `ryan-bakes.com` and `www.ryan-bakes.com`.
- Every other branch and pull request gets a preview deployment, and Vercel comments the URL on the
  PR. Previews are behind Vercel Authentication; the custom domains are public.
- The project runs Node 26.x, set by `engines.node` in `package.json` (it overrides the Node.js
  version in the Vercel project settings). pnpm comes from Corepack through the
  `ENABLE_EXPERIMENTAL_COREPACK=1` project variable and the root `packageManager` field. The build runs the website's `prebuild` (Studio schema extract,
  TypeGen and env validation) before `next build`.
- Environment variables are set in the Vercel project settings for Production and Preview. They
  must cover every name in `apps/website/.env.example`, or the build fails at env validation.
- **Speed Insights:** `<SpeedInsights />` in `app/layout.tsx` (`@vercel/speed-insights`) reports
  real visitors' Core Web Vitals, including client-side navigations, to the project's Speed Insights
  tab. It only collects once Speed Insights is enabled for the project in the Vercel dashboard. The
  free tier covers 10,000 events per rolling 30 days and pauses collection, without charging, past
  that. In local and CI builds (`next start`) its script request answers 404, which is expected.

## Content updates (Sanity webhook)

Publishing in the Studio does not trigger a rebuild. A Sanity webhook (configured in the Sanity project's
API settings) POSTs the published document to `https://ryan-bakes.com/api/revalidate`, and the route revalidates
the matching cache tags (see `ARCHITECTURE.md`).

- The webhook's secret must equal `SANITY_REVALIDATE_SECRET` in Vercel. A mismatch returns 401 and
  the site keeps serving cached content.
- Its projection must include `_id`, `_type`, `slug` and `tags`.
- The route logs every request with a `[revalidate]` prefix, so Vercel runtime logs show whether a
  webhook arrived and which tags it cleared.

Pages that only change at build time (the lists of recipe slugs and tags) update on the next
deployment.

## Sanity Studio

- The Studio is deployed to Sanity hosting with `sanity deploy`. Its URL is the value of
  `NEXT_PUBLIC_SANITY_STUDIO_URL`, and `/studio` on the website redirects there.
- The **Deploy CMS** workflow (`.github/workflows/deploy-cms.yml`) deploys the Studio, and its
  schema, every time a change to `apps/cms`, the root `package.json`, the lockfile, the workspace
  config or the workflow itself merges to `main`. You can also run it by hand from the Actions tab.
  It uses the `production` GitHub environment, runs typegen and the Studio build, then deploys with
  the `SANITY_AUTH_TOKEN` secret. Only one deploy runs at a time, and the newest merge wins.
- `deployment.appId` in `apps/cms/sanity.cli.ts` names the hosted Studio, so the deploy never
  prompts. If the Studio is ever recreated, update it from the project's Studios page in Sanity
  Manage.
- Or deploy from a machine that is signed in to Sanity: `pnpm deploy:cms`.
- A schema change reaches editors as soon as the deploy after its merge finishes.

## GitHub Actions

| Workflow                     | Runs on                               | What it does |
| ---------------------------- | ------------------------------------- | ------------ |
| `ci.yml`                     | Every PR, pushes to `main`, manual    | **Verify** (typegen, `biome ci`, `tsc` for both apps, unit tests; same checks as `pnpm ci:verify`, no secrets needed), then **Build** (the Studio, then the website with `next build --analyze`; skipped for fork PRs; uploads a `bundle-analysis` artifact, see [Bundle analysis](#bundle-analysis)), and on PRs **Publish bundle report** puts a per-route table on the PR's Artifacts tab. Also **Dependency review** (PRs; fails on new high or critical vulnerabilities) and **Lint workflows** (actionlint). |
| `pr-title.yml`               | PRs (opened, edited, updated)         | Runs commitlint on the PR title (`.github/commitlint-pr-title.config.mjs`: repo rules, no default ignores), because squash merges use it as the commit message. Skips bot PRs. |
| `codeql.yml`                 | PRs, pushes to `main`, weekly, manual | CodeQL (`security-extended`) for JavaScript/TypeScript and for the workflows themselves |
| `lighthouse.yml`             | PRs (not forks), manual               | Builds the website, serves it with `next start` and runs Lighthouse CI five times each on `/`, `/tags` and a recipe page, mobile then desktop. Budgets in `lighthouserc.json`. Also publishes the score tables on the PR's Artifacts tab. Not required yet; see [Lighthouse](#lighthouse). |
| `pr-screenshots.yml`         | PRs (not forks or Dependabot)         | Builds the website, serves it with `next start` and captures `/`, a recipe page, `/tags` and `/about` at desktop and phone widths, then posts them in one PR comment that later pushes update and on the PR's Artifacts tab. Not required; see [PR screenshots](#pr-screenshots). |
| `dependabot-autoapprove.yml` | Dependabot PRs                        | Turns on squash auto-merge for single-commit patch and minor updates; the rest wait for a person |
| `deploy-cms.yml`             | Pushes to `main` that touch the Studio, manual | Builds and deploys the Studio and its schema |

`ci.yml` has no path filter on purpose: the `main` ruleset requires the **Verify (typegen, biome,
tsc)** and **Build (non-fork PRs + main)** checks, and a skipped workflow would leave them pending.
Rename those jobs only together with the ruleset.

### PR artifacts

Three reports also appear on each pull request's **Artifacts** tab, a GitHub public preview
(turn on **Pull Request Artifacts** under Feature preview in your GitHub profile menu to see the tab):

| Artifact           | Published by                                           | Format |
| ------------------ | ------------------------------------------------------ | ------ |
| `Bundle report`    | `ci.yml`, **Publish bundle report (PR artifact)**     | Markdown table of each route's client JavaScript, compared with the latest successful `main` build |
| `Lighthouse`       | `lighthouse.yml`, **Publish Lighthouse summary (PR artifact)** | Markdown: budget result and the score tables from the job summary, mobile and desktop |
| `Page screenshots` | `pr-screenshots.yml`, **Post screenshots to the PR**   | Markdown with the screenshots as GitHub image attachments |

- **How:** `PUT /repos/{owner}/{repo}/pulls/{number}/artifacts/{name}` with the workflow's own
  token (`.github/scripts/publish-pr-artifact.sh`), and the pinned `gh-pr-artifact` CLI extension
  for the screenshots, because only it can upload image attachments. Each push saves a new version
  of the same artifact, tied to the commit that was checked.
- **Permissions:** publishing needs `pull-requests: write`, and image attachments also need
  `contents: write`. Only jobs that run no site code get those; they read files the read-only jobs
  uploaded. Fork and Dependabot PRs are skipped (no write token).
- **Why Markdown, not HTML:** the analyzer UI and Lighthouse's HTML reports both draw themselves
  with JavaScript (the analyzer also fetches its data from separate files). GitHub doesn't document
  whether HTML artifacts run scripts, and its own example report uses only CSS, so those stay
  workflow artifacts and the PR artifacts link to the run.
- **While it's a preview:** a failed publish only warns, and the job summaries, workflow artifacts
  and the screenshots comment keep working as before. Screenshot attachments can't be deleted and
  aren't removed when the PR closes, unlike the `pr-screenshots` branch.
- **Pinned tool:** `PR_ARTIFACT_VERSION` in `pr-screenshots.yml`. Dependabot doesn't track `gh`
  extensions, so bump it by hand.

### Lighthouse

- **Where to look:** the job summary of the **Lighthouse (performance + accessibility)** check shows
  the median scores per page, every accessibility, best-practices or SEO audit that didn't pass, and
  what each page's largest contentful paint waited for. Full HTML reports are in the run's
  `lighthouse-reports` artifact (kept 14 days). The same tables are the PR's `Lighthouse` artifact
  (see [PR artifacts](#pr-artifacts)).
- **Budgets** (`lighthouserc.json`, median of five runs): performance below 0.85 or accessibility
  below 1.0 fails the job; best practices and SEO below 0.95 only warn.
- **What it audits:** a local production build, not the Vercel preview, because previews sit behind
  Vercel Authentication. Auditing the preview would need a protection bypass secret in Actions.
- **Recipe page:** it prefers `/recipe/whipped-vanilla-honey-butter` (the `PREFERRED_RECIPE` env in
  the workflow) and falls back to the first prerendered recipe. It fails if the build lists none.
- **Best practices** reads 96 in CI only: `SanityLive` connects from `localhost`, which Sanity's
  CORS rules block, and that logs console errors. Production is an allowed origin.
- Lighthouse CI is pinned with a lockfile in `.github/lighthouse/`, so its version only changes when
  that lockfile does.

Local composite actions:

- `.github/actions/setup` enables Corepack, sets up Node with the pnpm store cache and runs
  `pnpm install --frozen-lockfile`.
- `.github/actions/write-website-env` writes `apps/website/.env` from repository variables and
  secrets for the Build job. Dependabot PRs read **Dependabot** secrets, so
  `SANITY_REVALIDATE_SECRET` and `SANITY_VIEWER_TOKEN` must be set there too for their Build job.

### Bundle analysis

- **What it is:** the Build job runs `next build --analyze`, so the same Turbopack build also writes
  Next.js's bundle analyzer (UI and data) to `apps/website/.next/diagnostics/analyze`. The job
  uploads that folder as the run's `bundle-analysis` artifact (kept 14 days). Runs on `main` give a
  baseline to compare a PR against.
- **How to view:** download and unzip the artifact, then serve the folder over HTTP, for example
  `npx serve bundle-analysis`, and open the URL it prints. The UI fetches its data, so opening the
  HTML file straight from disk doesn't work. Locally, `pnpm --filter website exec next analyze`
  builds and opens the same view.
- **On the PR:** the `Bundle report` artifact lists each route's client JavaScript (compressed and
  uncompressed) and the change from `main`, read from the analyzer's `data/route-summaries.json`.
  That file is Next.js's internal analyzer data, so if an upgrade changes its shape the report says
  it couldn't read it rather than failing the build.

### PR screenshots

- **Where to look:** a comment on the pull request from `github-actions[bot]`, headed "Page
  screenshots". It shows the first screen of the home page, a recipe page, `/tags` and `/about` at
  desktop (1280 px) and phone (390 px, 2x) widths; select a picture for the full page. Each push
  replaces the pictures in the same comment. The PR's `Page screenshots` artifact has the same
  pictures (see [PR artifacts](#pr-artifacts)).
- **What it captures:** a local production build of the PR, not the Vercel preview, for the same
  reason as Lighthouse: previews sit behind Vercel Authentication. It picks the recipe the same way
  as Lighthouse (`PREFERRED_RECIPE`, else the first prerendered recipe).
- **Where the images live:** the `pr-screenshots` branch, one `pr-<number>/<short sha>/` folder per
  open PR, linked from `raw.githubusercontent.com` (the repository is public). The workflow rewrites
  that branch as a single commit on every run, so it doesn't grow, and removes a PR's folder when
  the PR closes. Don't commit to it by hand or protect it with a ruleset. Each commit also carries
  an `apps/website/vercel.json` with `git.deploymentEnabled: false`, so Vercel skips the branch
  instead of failing a build for every push (the branch has no website to build).
- **Permissions:** the capture job runs the PR's code with a read-only token. Only the publish and
  cleanup jobs can write (`contents` to push the branch, `pull-requests` for the comment), and they
  run only the scripts in `.github/screenshots`, never the site.
- **Pinned tools:** `playwright-core` is pinned with a lockfile in `.github/screenshots/` and drives
  the Chrome already on the runner, so there is no browser download. The scripts are TypeScript run
  by Node 26 directly; the job type checks them first.

### Repository variables and secrets

Variables (non-secret identifiers): `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_SANITY_KEY`,
`NEXT_PUBLIC_SANITY_DATASET`, `NEXT_PUBLIC_SANITY_STUDIO_URL`, `SITE_CONFIG_KEY`,
`RECIPES_PAGE_KEY`, `TAGS_PAGE_KEY`.

Secrets: `SANITY_REVALIDATE_SECRET`, `SANITY_VIEWER_TOKEN`, `SANITY_AUTH_TOKEN` (Studio deploys only).

When you add an environment variable, add it in all of these places in one change:

1. `apps/website/shared/config/env.schema.ts` (and `env.client.ts` if it is `NEXT_PUBLIC_`)
2. `apps/website/.env.example` and the table in `README.md`
3. The Vercel project settings
4. A GitHub variable or secret, and the `write-website-env` action and the workflows that call it

## Dependencies

Dependabot (`.github/dependabot.yml`) opens grouped production and development npm updates, and one
grouped GitHub Actions update, every Monday at 8:00 America/Chicago. It waits 3 days after a release
(7 for majors) before proposing it, and titles PRs `build(deps): ...`. Major versions of `next`,
`react`, `react-dom` and `sanity` are ignored and upgraded by hand. The actionlint image in `ci.yml`
is pinned by digest and bumped by hand.

The auto-merge workflow turns on squash auto-merge only when the PR has a single commit and every
updated dependency is a patch or minor bump. Anything else (a major, an unknown update type, extra
commits pushed on top) is left for a person, and the workflow turns auto-merge back off if an
earlier run had turned it on. That also clears auto-merge you turned on by hand for such a PR
whenever Dependabot rebases it.

## Rolling back

- Website: promote an earlier production deployment in the Vercel dashboard, or revert the commit on
  `main`.
- Content: use the document's history in the Studio to restore an earlier revision, then publish.
