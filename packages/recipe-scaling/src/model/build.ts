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
	unscaledContext,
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
	LineAlternates,
	PanChoice,
	RecipeScalingSettings,
	ScaledLine,
	ScaleVariant,
	ScalingIngredient,
	ScalingModel,
	ScalingRecipe,
	ScalingUnit,
	ScalingVessel,
	ScalingWeight,
	UnitSystem,
} from "./types";

// The pot fill limit when a pot doesn't set its own, as a share of its capacity.
const defaultMaxFill = 0.75;
// How close a unit's milliliters must be to a ladder rung to stand for it (0.1%).
const ladderMatchTolerance = 0.001;
// One US cup, the volume an ingredient's grams per cup is measured in.
const cupMilliliters = 236.5882365;
// Grams in one of the common weight units, for units that don't set their own.
const knownGrams: Readonly<Record<string, number>> = {
	g: 1,
	gram: 1,
	grams: 1,
	kg: 1000,
	kilogram: 1000,
	kilograms: 1000,
	oz: 28.349523125,
	ounce: 28.349523125,
	ounces: 28.349523125,
	lb: 453.59237,
	lbs: 453.59237,
	pound: 453.59237,
	pounds: 453.59237,
};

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

function positive(value: number | undefined): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Grams in one of a weight unit, from its own field or its name. Undefined for other kinds. */
function gramsPerUnit(unit: ScalingUnit | undefined): number | undefined {
	if (unit?.kind !== "weight") {
		return undefined;
	}
	const own = positive(unit.grams);
	if (own !== undefined) {
		return own;
	}
	for (const label of [unit.abbreviation, unit.name]) {
		const known = knownGrams[label?.trim().toLowerCase() ?? ""];
		if (known !== undefined) {
			return known;
		}
	}
	return undefined;
}

/** What an ingredient converts with: its own grams per cup or grams each, or its shared weight's. */
type Conversion = Readonly<{
	gramsPerCup?: number | undefined;
	gramsEach?: number | undefined;
	/** Grams per cup came from a shared weight whose source gave a range. */
	perCupApproximate: boolean;
	/** Grams each came from a shared weight whose source gave a range. */
	eachApproximate: boolean;
}>;

/**
 * The line's own grams per cup and grams each come first; anything it leaves empty comes from the
 * shared ingredient weight it points at, if any.
 */
function conversionFor(ingredient: ScalingIngredient, weights: ReadonlyMap<string, ScalingWeight>): Conversion {
	const own = ingredient.scaling;
	const ref = own?.weight?._ref;
	const shared = ref ? weights.get(ref) : undefined;
	const ownPerCup = positive(own?.gramsPerCup);
	const ownEach = positive(own?.gramsEach);
	const sharedRange =
		shared !== undefined &&
		typeof shared.gramsMin === "number" &&
		typeof shared.gramsMax === "number" &&
		shared.gramsMax > shared.gramsMin;
	const sharedPerCup = ownPerCup === undefined ? positive(shared?.gramsPerCup) : undefined;
	const sharedEach = ownEach === undefined ? positive(shared?.gramsEach) : undefined;
	return {
		gramsPerCup: ownPerCup ?? sharedPerCup,
		gramsEach: ownEach ?? sharedEach,
		perCupApproximate: sharedPerCup !== undefined && sharedRange,
		eachApproximate: sharedEach !== undefined && sharedRange,
	};
}

function weightsById(weights: ReadonlyArray<ScalingWeight>): Map<string, ScalingWeight> {
	return new Map(weights.map((weight) => [weight._id.replace(/^drafts\./, ""), weight]));
}

type Grams = Readonly<{ grams: number; approximate: boolean }>;

/** An amount's weight in grams, or undefined when the unit and ingredient don't say enough. */
function toGrams(value: number, unit: ScalingUnit | undefined, conversion: Conversion): Grams | undefined {
	const perUnit = gramsPerUnit(unit);
	if (perUnit !== undefined) {
		return { grams: value * perUnit, approximate: false };
	}
	const perCup = conversion.gramsPerCup;
	if (unit?.kind === "volume" && perCup !== undefined && typeof unit.milliliters === "number") {
		return { grams: ((value * unit.milliliters) / cupMilliliters) * perCup, approximate: conversion.perCupApproximate };
	}
	const each = conversion.gramsEach;
	if (unit?.kind === "count" && each !== undefined) {
		return { grams: value * each, approximate: conversion.eachApproximate };
	}
	return undefined;
}

function convertedLine(
	amount: string,
	unit: Pick<ScalingUnit, "name" | "abbreviation" | "display">,
	approximate: boolean,
): ScaledLine {
	return {
		amount,
		display: unit.display ?? "Decimal",
		unitName: unit.name ?? "",
		unitAbbreviation: unit.abbreviation ?? "",
		showAmount: true,
		showUnit: true,
		approximate,
		toTaste: false,
	};
}

/** Grams shown with the dataset's own gram unit, or plain "g" when it has none. */
function gramsLine(grams: ReadonlyArray<number>, units: ReadonlyArray<ScalingUnit>, approximate: boolean): ScaledLine {
	const gramUnit = units.find((unit) => gramsPerUnit(unit) === 1);
	const text = grams.map((value) => toDecimalText(roundAmount(value, "grams").value)).join("-");
	return convertedLine(
		text,
		{
			name: gramUnit?.name ?? "Gram",
			abbreviation: gramUnit?.abbreviation ?? "g",
			display: "Decimal",
		},
		approximate,
	);
}

/**
 * A weight as cups or spoons, on the ladder. When the ends of a range land on different rungs, both are
 * shown in the smaller one, so 15-60 g of flour reads 2-8 Tbsp.
 */
function volumeLine(
	grams: ReadonlyArray<number>,
	perCup: number,
	rungs: ReadonlyMap<string, ScalingUnit>,
	approximate: boolean,
): ScaledLine | undefined {
	const milliliters = grams.map((value) => (value / perCup) * cupMilliliters);
	// Zero has no rung of its own; it takes the rung of the other end.
	const moved = milliliters.map((value) => (value > 0 ? toLadder(value) : undefined));
	const steps = moved.flatMap((part) => usVolumeLadder.filter((step) => step.id === part?.id));
	const smallest = steps.reduce<(typeof steps)[number] | undefined>(
		(least, step) => (least === undefined || step.milliliters < least.milliliters ? step : least),
		undefined,
	);
	const target = smallest ? rungs.get(smallest.id) : undefined;
	if (!smallest || !target || moved.some((part, index) => part === undefined && (milliliters[index] ?? 0) > 0)) {
		return undefined;
	}
	const sameRung = moved.every((part) => part === undefined || part.id === smallest.id);
	const amounts = sameRung
		? moved.map((part) => part?.amount ?? 0)
		: milliliters.map((value) => roundAmount(value / smallest.milliliters, ruleFor(target)).value);
	const text = amounts.map((amount) => formatValue(amount, target, ruleFor(target))).join("-");
	return convertedLine(text, target, approximate);
}

/**
 * The amount in grams and in cups and spoons. Weights convert to grams by unit; cups and spoons need
 * the ingredient's grams per cup, and counts its grams each. Weights show as cups only with grams per
 * cup. A system is left out when it would read the same as the line itself, or when the data is missing.
 */
function alternatesFor(
	values: ReadonlyArray<number>,
	unit: ScalingUnit | undefined,
	conversion: Conversion,
	units: ReadonlyArray<ScalingUnit>,
	rungs: ReadonlyMap<string, ScalingUnit>,
): LineAlternates | undefined {
	if (unit?.noCount === true || values.length === 0) {
		return undefined;
	}
	const weighed = values.map((value) => toGrams(value, unit, conversion));
	if (!weighed.every((part): part is Grams => part !== undefined)) {
		return undefined;
	}
	const grams = weighed.map((part) => part.grams);
	// A range may start at zero ("0-1 cup"), but something has to weigh more than nothing.
	if (!grams.every((value) => value >= 0) || !grams.some((value) => value > 0)) {
		return undefined;
	}

	const alternates: Partial<Record<UnitSystem, ScaledLine>> = {};
	if (gramsPerUnit(unit) !== 1) {
		// Weights convert exactly; only a shared weight's range makes grams approximate.
		alternates.grams = gramsLine(
			grams,
			units,
			weighed.some((part) => part.approximate),
		);
	}
	const perCup = conversion.gramsPerCup;
	if (unit?.kind === "weight" && perCup !== undefined) {
		const volume = volumeLine(grams, perCup, rungs, conversion.perCupApproximate);
		if (volume) {
			alternates.volume = volume;
		}
	}
	return Object.keys(alternates).length > 0 ? alternates : undefined;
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
	weights: ReadonlyMap<string, ScalingWeight> = new Map(),
): ScaledLine {
	const conversion = conversionFor(ingredient, weights);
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
		const written =
			amount.kind === "quantity" ? [amount.value] : amount.kind === "range" ? [amount.low, amount.high] : [];
		const alternates = behaviour === "fixed" ? alternatesFor(written, unit, conversion, units, rungs) : undefined;
		return {
			...blankLine(unit),
			amount: text,
			showAmount: !noCount && text.length > 0,
			showUnit: !noUnit,
			...(alternates ? { alternates } : {}),
		};
	}

	const parts = scaled.kind === "quantity" ? [scaled.value] : [scaled.low, scaled.high];
	const rounded = parts.map((value) => roundOne(value, unit, rungs));
	// Every part of a range lands on the same rung only by chance; when they don't, keep the original unit.
	const sameUnit = rounded.every((part) => part.unit?._id === rounded[0]?.unit?._id);
	const final = sameUnit ? rounded : parts.map((value) => roundOne(value, unit, new Map()));
	const shownUnit = final[0]?.unit ?? unit;
	const approximate = final.some((part) => part.approximate);

	const alternates = alternatesFor(parts, unit, conversion, units, rungs);

	let grams: string | undefined;
	const gramsEach = conversion.gramsEach;
	if (approximate && gramsEach !== undefined && scaled.kind === "quantity") {
		const weight = `${toDecimalText(roundAmount(scaled.value * gramsEach, "grams").value)} g`;
		// A weight from a range is only close, so say so here too.
		grams = conversion.eachApproximate ? `about ${weight}` : weight;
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
		...(alternates ? { alternates } : {}),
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
	weights: ReadonlyArray<ScalingWeight> = [],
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
	const weightLookup = weightsById(weights);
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
				lines[ingredient._key] = scaleLine(ingredient, units, context, rungs, weightLookup);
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

/**
 * Each ingredient's amount as written, in grams and in cups and spoons, by ingredient key. Works for
 * every recipe, scaled or not; ingredients that don't convert are left out.
 */
export function unitConversions(
	recipe: Pick<ScalingRecipe, "ingredients">,
	units: ReadonlyArray<ScalingUnit>,
	weights: ReadonlyArray<ScalingWeight> = [],
): Record<string, LineAlternates> {
	const rungs = ladderUnits(units);
	const weightLookup = weightsById(weights);
	const conversions: Record<string, LineAlternates> = {};
	for (const ingredient of recipe.ingredients ?? []) {
		// The written amount, so "Start low" and "To taste" don't change it: only its measuring system changes.
		const written: ScalingIngredient = { ...ingredient, scaling: { ...ingredient.scaling, behaviour: "fixed" } };
		const alternates = scaleLine(written, units, unscaledContext, rungs, weightLookup).alternates;
		if (alternates) {
			conversions[ingredient._key] = alternates;
		}
	}
	return conversions;
}
