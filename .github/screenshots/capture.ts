// Captures the key pages of a running site at desktop and phone widths for the PR screenshots
// workflow. For each page and width it saves the first screen (what a visitor sees before
// scrolling) and the full page as JPEGs, plus manifest.json describing them.
//
// Env:
//   BASE_URL     site to capture (default http://localhost:3000)
//   RECIPE_PATH  recipe page to capture, e.g. /recipe/whipped-vanilla-honey-butter (required)
//   OUT_DIR      where to write the images and manifest (default ./screenshots)
//   CHROME_PATH  Chrome or Chromium binary (default: the installed Google Chrome, as on GitHub runners)
//
// Run with Node 26 (type stripping): node .github/screenshots/capture.ts

import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type BrowserContextOptions, chromium, type LaunchOptions, type Page } from "playwright-core";
import { type Manifest, type Missing, manifestFileName, type Shot, type ViewportSlug } from "./manifest.ts";

interface PageSpec {
	readonly page: string;
	readonly pageLabel: string;
	readonly path: string;
}

interface ViewportSpec {
	readonly slug: ViewportSlug;
	readonly label: string;
	readonly context: BrowserContextOptions & { readonly viewport: { readonly width: number; readonly height: number } };
}

const desktop: ViewportSpec = {
	slug: "desktop",
	label: "Desktop",
	context: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "reduce" },
};

const phone: ViewportSpec = {
	slug: "phone",
	label: "Phone",
	context: {
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 2,
		isMobile: true,
		hasTouch: true,
		reducedMotion: "reduce",
	},
};

const viewports: readonly ViewportSpec[] = [desktop, phone];

const jpegQuality = 80;
const navigationTimeoutMs = 60_000;
const imagesTimeoutMs = 15_000;

function requireEnv(name: string): string {
	const value = process.env[name];
	if (value === undefined || value.trim() === "") {
		throw new Error(`${name} is not set.`);
	}
	return value.trim();
}

function pagesToCapture(recipePath: string): readonly PageSpec[] {
	if (!/^\/recipe\/[a-z0-9-]+$/.test(recipePath)) {
		throw new Error(`RECIPE_PATH should look like /recipe/<slug>, got "${recipePath}".`);
	}
	return [
		{ page: "home", pageLabel: "Home", path: "/" },
		{ page: "recipe", pageLabel: "Recipe", path: recipePath },
		{ page: "tags", pageLabel: "Tags", path: "/tags" },
		{ page: "about", pageLabel: "About", path: "/about" },
	];
}

/** Scrolls through the page so lazy images load, then waits for fonts and images to finish. */
async function settle(page: Page): Promise<void> {
	await page.evaluate(async () => {
		await document.fonts.ready;
		const step = Math.max(window.innerHeight / 2, 200);
		for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
			window.scrollTo(0, y);
			await new Promise((done) => {
				setTimeout(done, 100);
			});
		}
		window.scrollTo(0, 0);
	});

	try {
		await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete), undefined, {
			timeout: imagesTimeoutMs,
		});
	} catch {
		// A slow image shouldn't fail the run; the capture shows whatever has loaded.
		console.warn(`  Some images on ${page.url()} were still loading after ${imagesTimeoutMs / 1000}s.`);
	}
}

async function main(): Promise<void> {
	const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
	const outDir = resolve(process.env.OUT_DIR ?? "screenshots");
	const pages = pagesToCapture(requireEnv("RECIPE_PATH"));
	const chromePath = process.env.CHROME_PATH;

	const launchOptions: LaunchOptions =
		chromePath !== undefined && chromePath !== "" ? { executablePath: chromePath } : { channel: "chrome" };

	await mkdir(outDir, { recursive: true });
	const browser = await chromium.launch(launchOptions);
	const shots: Shot[] = [];
	const missing: Missing[] = [];

	try {
		for (const viewport of viewports) {
			const context = await browser.newContext(viewport.context);
			try {
				for (const spec of pages) {
					const page = await context.newPage();
					const url = `${baseUrl}${spec.path}`;
					console.log(`${viewport.label}: ${url}`);

					const response = await page.goto(url, { waitUntil: "load", timeout: navigationTimeoutMs });
					if (response === null) {
						throw new Error(`${url} answered nothing.`);
					}
					// A page whose Sanity document isn't published yet answers 404. Note it in the comment
					// instead of failing the run; any other error status still fails.
					if (response.status() === 404) {
						console.warn(`  ${url} answered 404, so it is listed as missing.`);
						missing.push({ ...spec, viewport: viewport.slug, status: 404 });
						await page.close();
						continue;
					}
					if (!response.ok()) {
						throw new Error(`${url} answered ${response.status()}.`);
					}
					await settle(page);

					const fold = `${spec.page}-${viewport.slug}-fold.jpg`;
					const full = `${spec.page}-${viewport.slug}-full.jpg`;
					const common = { type: "jpeg", quality: jpegQuality, animations: "disabled", caret: "hide" } as const;
					await page.screenshot({ ...common, path: join(outDir, fold) });
					await page.screenshot({ ...common, path: join(outDir, full), fullPage: true });

					shots.push({ ...spec, viewport: viewport.slug, fold, full });
					await page.close();
				}
			} finally {
				await context.close();
			}
		}
	} finally {
		await browser.close();
	}

	const manifest: Manifest = {
		viewports: {
			desktop: { label: desktop.label, width: desktop.context.viewport.width },
			phone: { label: phone.label, width: phone.context.viewport.width },
		},
		shots,
		missing,
	};
	await writeFile(join(outDir, manifestFileName), `${JSON.stringify(manifest, null, "\t")}\n`);
	console.log(`Saved ${shots.length * 2} screenshots to ${outDir}`);
}

await main();
