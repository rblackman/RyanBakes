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
import { type Manifest, manifestFileName, type Shot, safeFileName, safeId, type ViewportSlug } from "./manifest.ts";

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

function checkShot(shot: Shot): void {
	if (!safeId.test(shot.page) || !safeFileName.test(shot.fold) || !safeFileName.test(shot.full)) {
		throw new Error(`Unexpected file names in the manifest for "${shot.page}".`);
	}
	if (!/^\/[a-z0-9/-]*$/.test(shot.path)) {
		throw new Error(`Unexpected path in the manifest: "${shot.path}".`);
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

	const pages = new Map<string, Map<ViewportSlug, Shot>>();
	for (const shot of manifest.shots) {
		checkShot(shot);
		const byViewport = pages.get(shot.page) ?? new Map<ViewportSlug, Shot>();
		byViewport.set(shot.viewport, shot);
		pages.set(shot.page, byViewport);
	}

	const order: readonly ViewportSlug[] = ["desktop", "phone"];
	const header = order.map((slug) => `${manifest.viewports[slug].label} (${manifest.viewports[slug].width} px)`);

	const rows = [...pages.values()].map((byViewport) => {
		const first = byViewport.values().next().value;
		if (first === undefined) {
			return "";
		}
		const cells = order.map((slug) => {
			const shot = byViewport.get(slug);
			if (shot === undefined) {
				return "Not captured";
			}
			const alt = escapeHtml(`${shot.pageLabel} page, ${manifest.viewports[slug].label.toLowerCase()}, first screen`);
			return `<a href="${imageBase}/${shot.full}"><img src="${imageBase}/${shot.fold}" width="${thumbnailWidth[slug]}" alt="${alt}"></a>`;
		});
		return `| **${escapeHtml(first.pageLabel)}**<br>\`${first.path}\` | ${cells.join(" | ")} |`;
	});

	const body = [
		commentMarker,
		"### Page screenshots",
		"",
		`From a production build of ${headSha.slice(0, 7)} with the production dataset. Each picture is the first screen; select it for the whole page.`,
		"",
		`| Page | ${header.join(" | ")} |`,
		"| --- | --- | --- |",
		...rows.filter((row) => row !== ""),
		"",
		`<sub>Updated on every push by [this workflow run](${runUrl}). The images live on the \`${branch}\` branch and are removed when this pull request closes.</sub>`,
		"",
	].join("\n");

	await writeFile(outputFile, body);
}

await main();
