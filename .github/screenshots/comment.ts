// Writes the PR comment body for the PR screenshots workflow from the manifest that capture.ts
// wrote. Images are linked from the screenshots branch on raw.githubusercontent.com, which works
// because the repository is public.
//
// Usage: node .github/screenshots/comment.ts <screenshots-dir> <output-file>
// Env:
//   GITHUB_REPOSITORY    owner/name
//   SCREENSHOTS_BRANCH   branch that holds the images
//   IMAGE_PATH           folder on that branch, e.g. pr-84/0e4df42
//   HEAD_SHA             commit the screenshots were taken from
//   RUN_URL              link to the workflow run

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type Manifest,
	type Missing,
	manifestFileName,
	type Shot,
	safeFileName,
	safeId,
	type ViewportSlug,
} from "./manifest.ts";

const commentMarker = "<!-- ryan-bakes:pr-screenshots -->";

const thumbnailWidth: Readonly<Record<ViewportSlug, number>> = { desktop: 420, phone: 170 };

function requireEnv(name: string, pattern: RegExp): string {
	const value = process.env[name];
	if (value === undefined || !pattern.test(value)) {
		throw new Error(`${name} is missing or malformed.`);
	}
	return value;
}

function escapeHtml(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function checkEntry(entry: Shot | Missing): void {
	if (!safeId.test(entry.page)) {
		throw new Error(`Unexpected page id in the manifest: "${entry.page}".`);
	}
	if ("fold" in entry && (!safeFileName.test(entry.fold) || !safeFileName.test(entry.full))) {
		throw new Error(`Unexpected file names in the manifest for "${entry.page}".`);
	}
	if (!/^\/[a-z0-9/-]*$/.test(entry.path)) {
		throw new Error(`Unexpected path in the manifest: "${entry.path}".`);
	}
}

async function main(): Promise<void> {
	const [inputDir, outputFile] = process.argv.slice(2);
	if (inputDir === undefined || outputFile === undefined) {
		throw new Error("Usage: comment.ts <screenshots-dir> <output-file>");
	}

	const repository = requireEnv("GITHUB_REPOSITORY", /^[\w.-]+\/[\w.-]+$/);
	const branch = requireEnv("SCREENSHOTS_BRANCH", /^[\w.-]+$/);
	const imagePath = requireEnv("IMAGE_PATH", /^pr-\d+\/[0-9a-f]{7,40}$/);
	const headSha = requireEnv("HEAD_SHA", /^[0-9a-f]{40}$/);
	const runUrl = requireEnv("RUN_URL", /^https:\/\/github\.com\/[\w./-]+$/);

	const manifest = JSON.parse(await readFile(join(inputDir, manifestFileName), "utf8")) as Manifest;
	const imageBase = `https://raw.githubusercontent.com/${repository}/${branch}/${imagePath}`;

	interface Row {
		readonly pageLabel: string;
		readonly path: string;
		readonly cells: Map<ViewportSlug, string>;
	}

	// Captured pages come first, in the order capture.ts visited them, then any that answered 404.
	const rows = new Map<string, Row>();
	function rowFor(entry: Shot | Missing): Row {
		checkEntry(entry);
		const existing = rows.get(entry.page);
		if (existing !== undefined) {
			return existing;
		}
		const row: Row = { pageLabel: entry.pageLabel, path: entry.path, cells: new Map() };
		rows.set(entry.page, row);
		return row;
	}

	const entries: readonly (Shot | Missing)[] = [...manifest.shots, ...(manifest.missing ?? [])];
	for (const entry of entries) {
		const row = rowFor(entry);
		if ("fold" in entry) {
			const viewportLabel = manifest.viewports[entry.viewport].label.toLowerCase();
			const alt = escapeHtml(`${entry.pageLabel} page, ${viewportLabel}, first screen`);
			row.cells.set(
				entry.viewport,
				`<a href="${imageBase}/${entry.full}"><img src="${imageBase}/${entry.fold}" width="${thumbnailWidth[entry.viewport]}" alt="${alt}"></a>`,
			);
		} else {
			row.cells.set(entry.viewport, `Answered ${entry.status}, so not captured (is it published?)`);
		}
	}

	const order: readonly ViewportSlug[] = ["desktop", "phone"];
	const header = order.map((slug) => `${manifest.viewports[slug].label} (${manifest.viewports[slug].width} px)`);
	const tableRows = [...rows.values()].map((row) => {
		const cells = order.map((slug) => row.cells.get(slug) ?? "Not captured");
		return `| **${escapeHtml(row.pageLabel)}**<br>\`${row.path}\` | ${cells.join(" | ")} |`;
	});

	const body = [
		commentMarker,
		"### Page screenshots",
		"",
		`From a production build of ${headSha.slice(0, 7)} with the production dataset. Each picture is the first screen; select it for the whole page.`,
		"",
		`| Page | ${header.join(" | ")} |`,
		"| --- | --- | --- |",
		...tableRows,
		"",
		`<sub>Updated on every push by [this workflow run](${runUrl}). The images live on the \`${branch}\` branch and are removed when this pull request closes.</sub>`,
		"",
	].join("\n");

	await writeFile(outputFile, body);
}

await main();
