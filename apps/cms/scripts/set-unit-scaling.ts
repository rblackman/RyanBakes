import { getCliClient } from "sanity/cli";

/**
 * Fills in the scaling fields (kind, milliliters, rounding) on the existing units of measure, so
 * recipes can scale amounts in them. A one-off for the units that existed before scaling did.
 *
 * Dry run by default: `pnpm --filter cms units:scaling` prints what would change and writes nothing.
 * `pnpm --filter cms units:scaling --apply` writes it. Fields that already have a value are left
 * alone, so running it again changes nothing. Units it doesn't recognize are listed for you to set
 * by hand in the Studio.
 */

type Kind = "weight" | "volume" | "count" | "none";
type Rounding = "grams" | "tenths" | "eighths" | "quarters" | "count" | "none";
type Plan = Readonly<{ kind: Kind; rounding: Rounding; milliliters?: number }>;

type UnitDocument = {
	_id: string;
	name?: string;
	abbreviation?: string;
	noUnit?: boolean | null;
	noCount?: boolean | null;
	kind?: string;
	milliliters?: number | null;
	rounding?: string;
};

// Keyed by unit name, lower case. US volumes: 1 cup = 16 Tbsp = 48 tsp.
const plans: Record<string, Plan> = {
	teaspoon: { kind: "volume", rounding: "eighths", milliliters: 4.92892159375 },
	tablespoon: { kind: "volume", rounding: "eighths", milliliters: 14.78676478125 },
	cup: { kind: "volume", rounding: "quarters", milliliters: 236.5882365 },
	gram: { kind: "weight", rounding: "grams" },
	ounces: { kind: "weight", rounding: "tenths" },
	pounds: { kind: "weight", rounding: "quarters" },
	sticks: { kind: "count", rounding: "count" },
	cloves: { kind: "count", rounding: "count" },
	large: { kind: "count", rounding: "count" },
	medium: { kind: "count", rounding: "count" },
	can: { kind: "count", rounding: "count" },
	"no unit": { kind: "count", rounding: "count" },
	"no unit or count": { kind: "none", rounding: "none" },
};

function planFor(unit: UnitDocument): Plan | undefined {
	const name = unit.name?.trim().toLowerCase();
	if (name && plans[name]) {
		return plans[name];
	}
	if (unit.noCount === true) {
		return { kind: "none", rounding: "none" };
	}
	return undefined;
}

function label(unit: UnitDocument): string {
	const name = unit.name ?? unit._id;
	return unit._id.startsWith("drafts.") ? `${name} (draft)` : name;
}

async function main() {
	const apply = process.argv.includes("--apply");
	// Raw perspective, so unpublished drafts are seeded too: publishing an unseeded draft would
	// otherwise replace the published unit and drop the new fields.
	const client = getCliClient({ apiVersion: "2025-02-19" }).withConfig({ perspective: "raw" });
	const units = await client.fetch<UnitDocument[]>(
		`*[_type == "unit" && !(_id in path("versions.**"))] | order(name asc, _id asc){_id, name, abbreviation, noUnit, noCount, kind, milliliters, rounding}`,
	);

	const transaction = client.transaction();
	let changes = 0;
	const unknown: string[] = [];

	for (const unit of units) {
		const plan = planFor(unit);
		if (!plan) {
			unknown.push(unit.name ?? unit._id);
			continue;
		}

		const set: Record<string, string | number> = {};
		if (!unit.kind) {
			set.kind = plan.kind;
		}
		if (!unit.rounding) {
			set.rounding = plan.rounding;
		}
		if (plan.milliliters !== undefined && typeof unit.milliliters !== "number") {
			set.milliliters = plan.milliliters;
		}

		const fields = Object.entries(set);
		if (fields.length === 0) {
			console.log(`  ${label(unit)}: already set`);
			continue;
		}

		changes += 1;
		console.log(`  ${label(unit)}: ${fields.map(([key, value]) => `${key} = ${value}`).join(", ")}`);
		// setIfMissing, so a value an editor adds after the fetch above is kept.
		transaction.patch(unit._id, (patch) => patch.setIfMissing(set));
	}

	if (unknown.length > 0) {
		console.log(`\nNot recognized, set these by hand in the Studio: ${unknown.join(", ")}`);
	}

	if (changes === 0) {
		console.log("\nNothing to change.");
		return;
	}

	if (!apply) {
		console.log(`\nDry run: ${changes} unit(s) would change. Run again with --apply to write them.`);
		return;
	}

	await transaction.commit();
	console.log(`\nUpdated ${changes} unit(s).`);
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
