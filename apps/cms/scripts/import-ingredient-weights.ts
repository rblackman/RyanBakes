import { readFile } from "node:fs/promises";
import { weightValues } from "@ryan-bakes/recipe-scaling";
import { getCliClient } from "sanity/cli";

/**
 * Loads rows from a weight chart into the shared Ingredient weights list.
 *
 * `pnpm --filter cms weights:import --file <rows.json>` prints what would change and writes nothing.
 * Add `--apply` to write it. Give `--file` more than once to load several sources in one run.
 *
 * The file holds one source and its rows, as the source wrote them:
 *
 *   {
 *     "source": { "name": "King Arthur Baking", "url": "https://…", "importedAt": "2026-12-20" },
 *     "rows": [
 *       { "name": "All-Purpose Flour", "volume": "1 cup", "grams": "120", "aliases": ["AP flour"] },
 *       { "name": "Blueberries (fresh or frozen)", "volume": "1 cup", "grams": "140 to 170" },
 *       { "name": "Eggs", "volume": "1 large", "grams": 50 }
 *     ]
 *   }
 *
 * Each row becomes one document whose id comes from the source and the name, so importing again
 * updates rows in place. Entries marked "Keep my changes when the list is imported again" are left
 * alone, and aliases you added are kept. Rows the script can't turn into grams per cup or grams each
 * (no number, no weight) are listed and skipped. Keep chart files out of the repository: they are
 * the source's data, used here only to calculate.
 */

type Row = Readonly<{
	name?: string;
	volume?: string;
	grams?: string | number;
	aliases?: ReadonlyArray<string>;
	notes?: string;
}>;

type SourceFile = Readonly<{
	source?: Readonly<{ name?: string; url?: string; importedAt?: string }>;
	rows?: ReadonlyArray<Row>;
}>;

type Existing = {
	_id: string;
	name?: string | null;
	volume?: string | null;
	gramsMin?: number | null;
	gramsMax?: number | null;
	gramsPerCup?: number | null;
	gramsEach?: number | null;
	eachLabel?: string | null;
	keepOnImport?: boolean | null;
	aliases?: string[] | null;
	source?: { name?: string | null; url?: string | null; importedAt?: string | null } | null;
};

type Planned = Readonly<{
	_id: string;
	name: string;
	volume: string;
	gramsMin: number;
	gramsMax: number | undefined;
	gramsPerCup: number | undefined;
	gramsEach: number | undefined;
	eachLabel: string | undefined;
	aliases: ReadonlyArray<string>;
	notes: string | undefined;
	source: Readonly<{ name: string; url?: string; importedAt: string }>;
}>;

function slugify(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.slice(0, 80)
		.replace(/^-|-$/g, "");
}

function fileArguments(argv: ReadonlyArray<string>): string[] {
	const files: string[] = [];
	argv.forEach((value, index) => {
		const next = argv[index + 1];
		if (value === "--file" && next) {
			files.push(next);
		}
	});
	return files;
}

function eachLabelFrom(volume: string): string | undefined {
	const paren = volume.indexOf("(");
	const lead = (paren === -1 ? volume : volume.slice(0, paren)).trim();
	// Drop the leading amount: "1 large" -> "large", "1 1/2 sticks" -> "sticks".
	const words = lead
		.split(" ")
		.filter((part) => !/^[\d./]+$/.test(part))
		.join(" ")
		.trim();
	return words.length > 0 ? words : undefined;
}

// GROQ returns null for a missing field; the plan uses undefined.
function value<T>(field: T | null | undefined): T | undefined {
	return field ?? undefined;
}

/** True when an import would change something, so unchanged rows keep their import date. */
function differs(existing: Existing, planned: Planned): boolean {
	const aliases = new Set(existing.aliases ?? []);
	return (
		value(existing.name) !== planned.name ||
		value(existing.volume) !== planned.volume ||
		value(existing.gramsMin) !== planned.gramsMin ||
		value(existing.gramsMax) !== planned.gramsMax ||
		value(existing.gramsPerCup) !== planned.gramsPerCup ||
		value(existing.gramsEach) !== planned.gramsEach ||
		value(existing.eachLabel) !== planned.eachLabel ||
		value(existing.source?.name) !== planned.source.name ||
		value(existing.source?.url) !== planned.source.url ||
		planned.aliases.some((alias) => !aliases.has(alias))
	);
}

async function main() {
	const apply = process.argv.includes("--apply");
	const files = fileArguments(process.argv);
	if (files.length === 0) {
		console.error("Give at least one --file <rows.json>.");
		process.exitCode = 1;
		return;
	}

	const today = new Date().toISOString().slice(0, 10);
	const planned = new Map<string, Planned>();
	const skipped: string[] = [];
	const duplicates: string[] = [];

	for (const file of files) {
		const parsed = JSON.parse(await readFile(file, "utf8")) as SourceFile;
		const sourceName = parsed.source?.name?.trim();
		if (!sourceName) {
			console.error(`${file}: the source needs a name.`);
			process.exitCode = 1;
			return;
		}
		const source = {
			name: sourceName,
			...(parsed.source?.url ? { url: parsed.source.url } : {}),
			importedAt: parsed.source?.importedAt ?? today,
		};

		for (const row of parsed.rows ?? []) {
			const name = row.name?.trim();
			const volume = row.volume?.trim() ?? "";
			const values = weightValues(volume, row.grams);
			if (!name || !values) {
				skipped.push(`${name ?? "(no name)"}: "${volume}" = "${row.grams ?? ""}" (${sourceName})`);
				continue;
			}
			// slugify never leaves "--", so the double hyphen keeps source and name apart: "a-b" + "c" and
			// "a" + "b-c" get different ids.
			const id = `ingredientWeight-${slugify(sourceName)}--${slugify(name)}`;
			if (planned.has(id)) {
				duplicates.push(`${name} (${sourceName})`);
				continue;
			}
			const grams = String(row.grams)
				.split(/\s*(?:to|-|–)\s*/)
				.map(Number);
			const gramsMin = grams[0] ?? 0;
			const gramsMax = grams.length > 1 && (grams[1] ?? 0) > gramsMin ? grams[1] : undefined;
			planned.set(id, {
				_id: id,
				name,
				volume,
				gramsMin,
				gramsMax,
				gramsPerCup: values.gramsPerCup,
				gramsEach: values.gramsEach,
				eachLabel: values.gramsEach === undefined ? undefined : eachLabelFrom(volume),
				aliases: (row.aliases ?? []).map((alias) => alias.trim()).filter((alias) => alias.length > 0),
				notes: row.notes?.trim() || undefined,
				source,
			});
		}
	}

	const client = getCliClient({ apiVersion: "2025-02-19" }).withConfig({ perspective: "raw" });
	const ids = [...planned.keys()];
	const existing = await client.fetch<Existing[]>(
		`*[_id in $ids]{_id, name, volume, gramsMin, gramsMax, gramsPerCup, gramsEach, eachLabel, keepOnImport, aliases, source}`,
		{ ids: [...ids, ...ids.map((id) => `drafts.${id}`)] },
	);
	const byId = new Map(existing.map((document) => [document._id, document]));

	const created: Planned[] = [];
	const updated: Planned[] = [];
	const kept: string[] = [];
	const drafted: string[] = [];
	let unchanged = 0;

	for (const row of planned.values()) {
		const current = byId.get(row._id);
		const draft = byId.get(`drafts.${row._id}`);
		if (current?.keepOnImport || draft?.keepOnImport) {
			kept.push(row.name);
		} else if (draft) {
			// Publishing that draft later would undo the import, so leave it for you to publish or discard.
			drafted.push(row.name);
		} else if (!current) {
			created.push(row);
		} else if (differs(current, row)) {
			updated.push(row);
		} else {
			unchanged += 1;
		}
	}

	const bySource = new Map<string, number>();
	for (const row of planned.values()) {
		bySource.set(row.source.name, (bySource.get(row.source.name) ?? 0) + 1);
	}
	console.log(`Rows read: ${planned.size + skipped.length + duplicates.length}`);
	for (const [name, count] of bySource) {
		console.log(`  ${name}: ${count} usable`);
	}
	console.log(
		`New: ${created.length}, changed: ${updated.length}, unchanged: ${unchanged}, kept as you edited: ${kept.length}`,
	);
	for (const row of [...created, ...updated].slice(0, 15)) {
		const value = row.gramsPerCup === undefined ? `${row.gramsEach} g each` : `${row.gramsPerCup} g per cup`;
		console.log(
			`  ${row.name}: ${row.volume} = ${row.gramsMin}${row.gramsMax ? `-${row.gramsMax}` : ""} g -> ${value}`,
		);
	}
	if (skipped.length > 0) {
		console.log(`\nSkipped, no conversion (${skipped.length}):\n  ${skipped.join("\n  ")}`);
	}
	if (drafted.length > 0) {
		console.log(
			`\nSkipped, unpublished edits in the Studio (${drafted.length}); publish or discard them, then import again:\n  ${drafted.join("\n  ")}`,
		);
	}
	if (duplicates.length > 0) {
		console.log(`\nSkipped, same name twice in one source (${duplicates.length}):\n  ${duplicates.join("\n  ")}`);
	}

	const writes = [...created, ...updated];
	if (writes.length === 0) {
		console.log("\nNothing to change.");
		return;
	}
	if (!apply) {
		console.log(`\nDry run: ${writes.length} entries would be written. Run again with --apply to write them.`);
		return;
	}

	// In batches, so one transaction stays well under the API's size limit.
	for (let start = 0; start < writes.length; start += 100) {
		const transaction = client.transaction();
		for (const row of writes.slice(start, start + 100)) {
			transaction.createIfNotExists({ _id: row._id, _type: "ingredientWeight", name: row.name });
			transaction.patch(row._id, (patch) => {
				const set: Record<string, unknown> = {
					name: row.name,
					volume: row.volume,
					gramsMin: row.gramsMin,
					source: row.source,
				};
				const unset: string[] = [];
				for (const [key, value] of Object.entries({
					gramsMax: row.gramsMax,
					gramsPerCup: row.gramsPerCup,
					gramsEach: row.gramsEach,
					eachLabel: row.eachLabel,
				})) {
					if (value === undefined) {
						unset.push(key);
					} else {
						set[key] = value;
					}
				}
				// Aliases you added stay; the source's are added once.
				const aliases = [...new Set([...(byId.get(row._id)?.aliases ?? []), ...row.aliases])];
				if (aliases.length > 0) {
					set.aliases = aliases;
				}
				let next = patch.set(set).setIfMissing({ keepOnImport: false });
				if (row.notes) {
					next = next.setIfMissing({ notes: row.notes });
				}
				return unset.length > 0 ? next.unset(unset) : next;
			});
		}
		await transaction.commit();
	}
	console.log(`\nWrote ${writes.length} entries.`);
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
