// Writes a Markdown table of each route's client JavaScript from the bundle analyzer data that
// `next build --analyze` leaves in .next/diagnostics/analyze, compared with main when a baseline
// is given. The CI workflow publishes it as the "Bundle report" pull request artifact.
//
// Usage: node .github/scripts/bundle-report.mjs <analyze dir> [baseline analyze dir] [run url]
// Reads <dir>/data/route-summaries.json: [{ route, client: { size, compressed_size } }, ...].
// That file is Next.js's own analyzer data, not a documented API, so the script checks each
// field and says so in the report when the shape isn't what it expects.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const [analyzeDir, baselineDir, runUrl] = process.argv.slice(2);

if (!analyzeDir) {
	console.error("Usage: bundle-report.mjs <analyze dir> [baseline analyze dir] [run url]");
	process.exit(1);
}

/** Reads route-summaries.json into a map of route to client sizes, or undefined if unreadable. */
function readSummaries(dir) {
	const file = path.join(dir, "data", "route-summaries.json");
	if (!existsSync(file)) {
		return undefined;
	}
	let parsed;
	try {
		parsed = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
	if (!Array.isArray(parsed)) {
		return undefined;
	}
	const routes = new Map();
	for (const entry of parsed) {
		const route = entry?.route;
		const size = entry?.client?.size;
		const compressed = entry?.client?.compressed_size;
		if (typeof route !== "string" || typeof size !== "number") {
			continue;
		}
		routes.set(route, { size, compressed: typeof compressed === "number" ? compressed : undefined });
	}
	return routes;
}

function kib(bytes) {
	if (bytes === undefined) {
		return "n/a";
	}
	return `${(bytes / 1024).toFixed(1)} KiB`;
}

function delta(current, previous) {
	if (current === undefined || previous === undefined) {
		return "n/a";
	}
	const change = current - previous;
	if (Math.abs(change) < 512) {
		return "no change";
	}
	const sign = change > 0 ? "+" : "−";
	const percent = previous > 0 ? ` (${sign}${((Math.abs(change) / previous) * 100).toFixed(1)}%)` : "";
	return `${sign}${(Math.abs(change) / 1024).toFixed(1)} KiB${percent}`;
}

/** Keeps a route like /recipe/[slug] from being read as a Markdown link. */
function code(text) {
	return `\`${text.replaceAll("`", "'")}\``;
}

const current = readSummaries(analyzeDir);
const baseline = baselineDir ? readSummaries(baselineDir) : undefined;

const lines = ["# Bundle report", ""];

if (!current || current.size === 0) {
	lines.push(
		"The bundle analyzer data from this build couldn't be read (`data/route-summaries.json` is missing or in a shape this script doesn't know). Next.js may have changed its analyzer output.",
		"",
	);
} else {
	lines.push(
		"Client JavaScript each route loads, from `next build --analyze` on this commit. Sizes are the analyzer's own figures for everything the route loads, shared chunks included.",
		"",
	);
	if (baseline) {
		lines.push(
			"Compared with the latest successful build on `main`. Changes under 0.5 KiB show as no change.",
			"",
			"| Route | Compressed | Change | Uncompressed | Change |",
			"| --- | ---: | ---: | ---: | ---: |",
		);
	} else {
		lines.push(
			"No baseline from `main` was available, so there's no comparison this time.",
			"",
			"| Route | Compressed | Uncompressed |",
			"| --- | ---: | ---: |",
		);
	}

	// Route handlers, metadata files and the like load no client JavaScript; list them once instead
	// of as rows of zeros, unless they gained some.
	const isEmpty = (route) => current.get(route)?.size === 0 && (baseline?.get(route)?.size ?? 0) === 0;
	const routes = [...current.keys()].sort();
	const emptyRoutes = routes.filter(isEmpty);
	for (const route of routes.filter((candidate) => !isEmpty(candidate))) {
		const now = current.get(route);
		if (baseline) {
			const before = baseline.get(route);
			const label = before ? code(route) : `${code(route)} (new)`;
			lines.push(
				`| ${label} | ${kib(now.compressed)} | ${delta(now.compressed, before?.compressed)} | ${kib(now.size)} | ${delta(now.size, before?.size)} |`,
			);
		} else {
			lines.push(`| ${code(route)} | ${kib(now.compressed)} | ${kib(now.size)} |`);
		}
	}

	if (emptyRoutes.length > 0) {
		lines.push("", `No client JavaScript: ${emptyRoutes.map(code).join(", ")}.`);
	}
	if (baseline) {
		const removed = [...baseline.keys()].filter((route) => !current.has(route)).sort();
		if (removed.length > 0) {
			lines.push("", `Routes no longer in the build: ${removed.map(code).join(", ")}.`);
		}
	}
	lines.push("");
}

lines.push(
	"For module-level detail, download this run's `bundle-analysis` workflow artifact, unzip it and serve the folder over HTTP (for example `npx serve bundle-analysis`); the analyzer UI fetches its data, so it can't run as a pull request artifact.",
	"",
);
if (runUrl && /^https:\/\/github\.com\/[\w./-]+$/.test(runUrl)) {
	lines.push(`Made by [this workflow run](${runUrl}).`, "");
}

console.log(lines.join("\n"));
