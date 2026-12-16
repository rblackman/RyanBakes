// Writes the "Page screenshots" pull request artifact from the manifest that capture.ts wrote.
// Images are referenced by relative path; `gh pr-artifact publish --attach` uploads each one and
// rewrites the reference to its GitHub attachment URL. The list of files to attach goes to a
// second file, one name per line, so the workflow attaches exactly what the Markdown references.
//
// Usage: node .github/screenshots/artifact.ts <screenshots-dir> <markdown-file> <attach-list-file>
// Env:
//   HEAD_SHA   commit the screenshots were taken from
//   RUN_URL    link to the workflow run

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Manifest, type Missing, manifestFileName, type Shot, safeFileName, safeId } from "./manifest.ts";

function requireEnv(name: string, pattern: RegExp): string {
	const value = process.env[name];
	if (value === undefined || !pattern.test(value)) {
		throw new Error(`${name} is missing or malformed.`);
	}
	return value;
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

/** Keeps text from the manifest from being read as Markdown or HTML. */
function escapeText(text: string): string {
	return text.replace(/[\\`*_[\]<>#|!]/g, (character) => `\\${character}`);
}

async function main(): Promise<void> {
	const [inputDir, markdownFile, attachListFile] = process.argv.slice(2);
	if (inputDir === undefined || markdownFile === undefined || attachListFile === undefined) {
		throw new Error("Usage: artifact.ts <screenshots-dir> <markdown-file> <attach-list-file>");
	}

	const headSha = requireEnv("HEAD_SHA", /^[0-9a-f]{40}$/);
	const runUrl = requireEnv("RUN_URL", /^https:\/\/github\.com\/[\w./-]+$/);

	const manifest = JSON.parse(await readFile(join(inputDir, manifestFileName), "utf8")) as Manifest;

	const attachments = new Set<string>();
	const sections: string[] = [];
	const byPage = new Map<string, (Shot | Missing)[]>();
	for (const entry of [...manifest.shots, ...(manifest.missing ?? [])]) {
		checkEntry(entry);
		const list = byPage.get(entry.page) ?? [];
		list.push(entry);
		byPage.set(entry.page, list);
	}

	for (const entries of byPage.values()) {
		const first = entries[0];
		if (first === undefined) {
			continue;
		}
		sections.push(`## ${escapeText(first.pageLabel)}`, "", `\`${first.path}\``, "");
		for (const entry of entries) {
			const viewport = manifest.viewports[entry.viewport];
			const heading = `${viewport.label} (${viewport.width} px)`;
			if ("fold" in entry) {
				attachments.add(entry.fold);
				attachments.add(entry.full);
				const alt = escapeText(`${entry.pageLabel} page, ${viewport.label.toLowerCase()}, first screen`);
				sections.push(
					`### ${heading}`,
					"",
					`[![${alt}](./${entry.fold})](./${entry.full})`,
					"",
					`[Whole page](./${entry.full})`,
					"",
				);
			} else {
				sections.push(`### ${heading}`, "", `Answered ${entry.status}, so not captured (is it published?)`, "");
			}
		}
	}

	const body = [
		"# Page screenshots",
		"",
		`From a production build of ${headSha.slice(0, 7)} with the production dataset. Each picture is the first screen; select it, or **Whole page**, for the full-length capture.`,
		"",
		...sections,
		`Made by [this workflow run](${runUrl}).`,
		"",
	].join("\n");

	await writeFile(markdownFile, body);
	await writeFile(attachListFile, `${[...attachments].join("\n")}\n`);
}

await main();
