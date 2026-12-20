import { type Amount, parseAmount } from "../amount";
import { formatAsFraction, toDecimalText } from "../fraction";
import { toLadder, usVolumeLadder } from "../ladder";
import { type RoundingRule, roundAmount } from "../rounding";
import {
	type Behaviour,
	buildScaleContext,
	type Growth,
	linearFactor,
	perVesselFactor,
	type ScaleContext,
	scaleAmount,
	scaleServings,
} from "../scale";
import {
	bottomAreaFactor,
	maxBatchMultiplier,
	type SizeBasis,
	sizeFactor,
	toVesselDimensions,
	type VesselDimensions,
	volumeQuarts,
} from "../vessel";
import { variantKey } from "./keys";
import type {
	PanChoice,
	RecipeScalingSettings,
	ScaledLine,
	ScaleVariant,
	ScalingIngredient,
	ScalingModel,
	ScalingRecipe,
	ScalingUnit,
	ScalingVessel,
} from "./types";

// The pot fill limit when a pot doesn't set its own, as a share of its capacity.
const defaultMaxFill = 0.75;
// How close a unit's milliliters must be to a ladder rung to stand for it (0.1%).
const ladderMatchTolerance = 0.001;

export const sizeNote = "Times and temperatures are for the original size, so start checking for doneness early.";

export { multiplierLabel, variantKey } from "./keys";

/** Text for a number in a unit: fractions for spoon and cup units, decimals for weights. */
function formatValue(value: number, unit: ScalingUnit | undefined, rule: RoundingRule): string {
	const decimals = rule === "grams" || rule === "tenths" || rule === "none";
	if (unit?.display === "Fraction" && !decimals) {
		return formatAsFraction(value);
	}
	return toDecimalText(value);
}

function ruleFor(unit: ScalingUnit | undefined): RoundingRule {
	if (unit?.rounding) {
		return unit.rounding;
	}
	switch (unit?.kind) {
		case "weight": {
			return "tenths";
		}
		case "count": {
			return "count";
		}
		default: {
			return "none";
		}
	}
}

/** The unit documents that stand for each rung of the spoon and cup ladder, keyed by rung id. */
function ladderUnits(units: ReadonlyArray<ScalingUnit>): Map<string, ScalingUnit> {
	const byRung = new Map<string, ScalingUnit>();
	for (const step of usVolumeLadder) {
		const match = units.find(
			(unit) =>
				unit.kind === "volume" &&
				typeof unit.milliliters === "number" &&
				Math.abs(unit.milliliters - step.milliliters) / step.milliliters < ladderMatchTolerance,
		);
		if (match) {
			byRung.set(step.id, match);
		}
	}
	return byRung;
}

type Rounded = Readonly<{ text: string; approximate: boolean; unit: ScalingUnit | undefined }>;

/**
 * Rounds one scaled number for its unit. A spoon or cup amount moves along the ladder first, so 6 tsp
 * reads 2 Tbsp. Units off the ladder keep their own unit and rounding.
 */
function roundOne(value: number, unit: ScalingUnit | undefined, rungs: ReadonlyMap<string, ScalingUnit>): Rounded {
	const onLadder =
		unit?.kind === "volume" &&
		typeof unit.milliliters === "number" &&
		[...rungs.values()].some((rungUnit) => rungUnit._id === unit._id);

	if (onLadder && unit && typeof unit.milliliters === "number") {
		const moved = toLadder(value * unit.milliliters);
		const target = moved ? rungs.get(moved.id) : undefined;
		if (moved && target) {
			return { text: formatValue(moved.amount, target, ruleFor(target)), approximate: false, unit: target };
		}
	}

	const rule = ruleFor(unit);
	const rounded = roundAmount(value, rule);
	return { text: formatValue(rounded.value, unit, rule), approximate: rounded.approximate, unit };
}

function blankLine(unit: ScalingUnit | undefined): ScaledLine {
	return {
		amount: "",
		display: unit?.display ?? "Decimal",
		unitName: unit?.name ?? "",
		unitAbbreviation: unit?.abbreviation ?? "",
		showAmount: false,
		showUnit: false,
		approximate: false,
		toTaste: false,
	};
}

/** One ingredient's amount for a batch and pan choice, ready to print. */
export function scaleLine(
	ingredient: ScalingIngredient,
	units: ReadonlyArray<ScalingUnit>,
	context: ScaleContext,
	rungs: ReadonlyMap<string, ScalingUnit> = ladderUnits(units),
): ScaledLine {
	const unit = units.find(({ _id }) => _id === ingredient.unit?._ref);
	const behaviour: Behaviour = ingredient.scaling?.behaviour ?? "linear";
	const amount: Amount = parseAmount(ingredient.amount);
	const scaled = scaleAmount(amount, behaviour, context);
	const noCount = unit?.noCount === true;
	const noUnit = unit?.noUnit === true;

	if (scaled.kind === "none") {
		return { ...blankLine(unit), toTaste: true };
	}

	// A fixed amount prints exactly as written: no rounding, and no move along the spoon ladder.
	if (behaviour === "fixed" || scaled.kind === "empty" || scaled.kind === "text") {
		const text = scaled.kind === "text" ? scaled.text : scaled.kind === "empty" ? "" : (ingredient.amount ?? "").trim();
		return {
			...blankLine(unit),
			amount: text,
			showAmount: !noCount && text.length > 0,
			showUnit: !noUnit,
		};
	}

	const parts = scaled.kind === "quantity" ? [scaled.value] : [scaled.low, scaled.high];
	const rounded = parts.map((value) => roundOne(value, unit, rungs));
	// Every part of a range lands on the same rung only by chance; when they don't, keep the original unit.
	const sameUnit = rounded.every((part) => part.unit?._id === rounded[0]?.unit?._id);
	const final = sameUnit ? rounded : parts.map((value) => roundOne(value, unit, new Map()));
	const shownUnit = final[0]?.unit ?? unit;
	const approximate = final.some((part) => part.approximate);

	let grams: string | undefined;
	const gramsEach = ingredient.scaling?.gramsEach;
	if (approximate && typeof gramsEach === "number" && gramsEach > 0 && scaled.kind === "quantity") {
		grams = `${toDecimalText(roundAmount(scaled.value * gramsEach, "grams").value)} g`;
	}

	return {
		amount: final.map((part) => part.text).join("-"),
		display: shownUnit?.display ?? "Decimal",
		unitName: shownUnit?.name ?? "",
		unitAbbreviation: shownUnit?.abbreviation ?? "",
		showAmount: !noCount,
		showUnit: !(shownUnit?.noUnit ?? false),
		approximate,
		toTaste: false,
		...(grams ? { grams } : {}),
	};
}

/** The factor one ingredient's grams follow in the baker's table. */
function gramsFactor(ingredient: ScalingIngredient, context: ScaleContext): number {
	const behaviour = ingredient.scaling?.behaviour ?? "linear";
	if (behaviour === "fixed") {
		return 1;
	}
	if (behaviour === "perVessel") {
		return perVesselFactor(context);
	}
	return linearFactor(context);
}

type PanOption = Readonly<{
	slug: string | undefined;
	label: string;
	note: string | undefined;
	vessel: ScalingVessel | undefined;
	sizeFactor: number;
	bottomAreaFactor: number;
}>;

function vesselSlug(vessel: ScalingVessel): string {
	return vessel.slug?.current ?? vessel._id;
}

function panOptions(scaling: RecipeScalingSettings, vessels: ReadonlyArray<ScalingVessel>): PanOption[] {
	const byId = new Map(vessels.map((vessel) => [vessel._id, vessel]));
	const base = scaling.baseVessel?._ref ? byId.get(scaling.baseVessel._ref) : undefined;
	const baseDims: VesselDimensions | undefined = base ? toVesselDimensions(base) : undefined;
	const basis: SizeBasis = scaling.sizeBasis ?? "area";

	const options: PanOption[] = [
		{
			slug: undefined,
			label: base?.name ?? "Original pan",
			note: undefined,
			vessel: base,
			sizeFactor: 1,
			bottomAreaFactor: 1,
		},
	];

	for (const option of scaling.vesselOptions ?? []) {
		const vessel = option.vessel?._ref ? byId.get(option.vessel._ref) : undefined;
		if (!vessel || vessel._id === base?._id) {
			continue;
		}
		const dims = toVesselDimensions(vessel);
		const override = typeof option.factor === "number" && option.factor > 0 ? option.factor : undefined;
		const computed = baseDims && dims ? sizeFactor(baseDims, dims, basis) : undefined;
		const factor = override ?? computed;
		if (factor === undefined) {
			continue;
		}
		const bottom = baseDims && dims ? bottomAreaFactor(baseDims, dims) : factor;
		options.push({
			slug: vesselSlug(vessel),
			label: vessel.name ?? "Another pan",
			note: option.note?.trim() || undefined,
			vessel,
			sizeFactor: factor,
			bottomAreaFactor: bottom,
		});
	}

	return options;
}

/** True when the batch fits: enough pans for `addVessels`, or room in the pot for `sameVessel`. */
function fits(growth: Growth, multiplier: number, pan: PanOption, batchVolume: number | undefined): boolean {
	if (growth === "addVessels") {
		// A recipe with no pan set (a syrup, a filling, loaves on any sheet) has no pans to count.
		if (!pan.vessel) {
			return true;
		}
		const owned = typeof pan.vessel.owned === "number" ? pan.vessel.owned : 1;
		return Math.max(1, Math.round(multiplier)) <= owned;
	}

	const vessel = pan.vessel;
	if (!vessel || batchVolume === undefined || batchVolume <= 0) {
		return true;
	}
	// Another pot holds the batch grown by its size difference.
	const volume = batchVolume * pan.sizeFactor;
	const dims = toVesselDimensions(vessel);
	const capacity =
		typeof vessel.capacity === "number" && vessel.capacity > 0
			? vessel.capacity
			: dims
				? volumeQuarts(dims)
				: undefined;
	if (capacity === undefined) {
		return true;
	}
	const maxFill = typeof vessel.maxFill === "number" ? vessel.maxFill / 100 : defaultMaxFill;
	return multiplier <= maxBatchMultiplier({ capacityQuarts: capacity, maxFill, batchVolumeQuarts: volume });
}

function notesFor(
	growth: Growth,
	context: ScaleContext,
	pan: PanOption,
	scaling: RecipeScalingSettings,
	isBase: boolean,
): string[] {
	if (isBase) {
		return [];
	}

	const notes: string[] = [];
	if (growth === "addVessels" && pan.vessel !== undefined && context.vesselCount > 1) {
		notes.push(`Makes ${context.vesselCount} pans: divide everything between ${context.vesselCount} × ${pan.label}.`);
	}
	if (pan.note) {
		notes.push(pan.note);
	}
	const recipeNote = scaling.note?.trim();
	if (recipeNote) {
		notes.push(recipeNote);
	}
	notes.push(sizeNote);
	return notes;
}

/**
 * Works out every batch and pan choice a scaled recipe offers, with each ingredient's printed amount,
 * so the page can switch between them without a server round trip. Undefined when scaling is off.
 * Pass stega-clean data: amounts and units are parsed and compared.
 */
export function buildScalingModel(
	recipe: ScalingRecipe,
	units: ReadonlyArray<ScalingUnit>,
	vessels: ReadonlyArray<ScalingVessel>,
): ScalingModel | undefined {
	const scaling = recipe.scaling;
	if (scaling?.enabled !== true) {
		return undefined;
	}

	const growth: Growth = scaling.growth ?? "addVessels";
	const multipliers = [...new Set([1, ...(scaling.multipliers ?? [])])]
		.filter((value) => Number.isFinite(value) && value > 0)
		.sort((a, b) => a - b);
	const pans = panOptions(scaling, vessels);
	const ingredients = recipe.ingredients ?? [];
	const rungs = ladderUnits(units);
	const batchVolume = typeof scaling.batchVolume === "number" ? scaling.batchVolume : undefined;

	const variants: Record<string, ScaleVariant> = {};
	for (const pan of pans) {
		for (const multiplier of multipliers) {
			const isBase = pan.slug === undefined && multiplier === 1;
			// The recipe as written is always offered, even when the Studio warned that it overfills.
			if (!isBase && !fits(growth, multiplier, pan, batchVolume)) {
				continue;
			}
			const context = buildScaleContext({
				growth,
				multiplier,
				sizeFactor: pan.sizeFactor,
				bottomAreaFactor: pan.bottomAreaFactor,
			});
			const lines: Record<string, ScaledLine> = {};
			const factors: Record<string, number> = {};
			for (const ingredient of ingredients) {
				lines[ingredient._key] = scaleLine(ingredient, units, context, rungs);
				factors[ingredient._key] = gramsFactor(ingredient, context);
			}
			const key = variantKey(pan.slug, multiplier);
			variants[key] = {
				key,
				multiplier,
				panSlug: pan.slug,
				isBase,
				pans: context.vesselCount,
				lines,
				factors,
				serves: recipe.serves ? scaleServings(recipe.serves, linearFactor(context)) : undefined,
				notes: notesFor(growth, context, pan, scaling, isBase),
			};
		}
	}

	const panChoices: PanChoice[] = pans
		.filter((pan) => multipliers.some((multiplier) => variants[variantKey(pan.slug, multiplier)] !== undefined))
		.map((pan) => ({ slug: pan.slug, label: pan.label }));

	return {
		multipliers,
		pans: panChoices,
		variants,
		baseKey: variantKey(undefined, 1),
	};
}
