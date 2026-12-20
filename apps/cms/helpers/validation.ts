import {
	checkAmountText,
	maxBatchMultiplier,
	toVesselDimensions,
	type VesselDimensions,
	volumeQuarts,
} from "@ryan-bakes/recipe-scaling";
import type { CustomValidator } from "sanity";
import blockToString from "./blockToString";

const apiVersion = "2025-01-01";
const placeholderPattern = /\blorem\s+ipsum\b/i;
const tagUsageQuery = `count(*[_type == "recipe" && $recipeTag in tags])`;

/**
 * Warns when Portable Text still contains "lorem ipsum" placeholder copy.
 * Use as a warning so editors can still save work in progress.
 */
export const warnOnPlaceholderText: CustomValidator<unknown[] | undefined> = (blocks) => {
	if (!Array.isArray(blocks)) {
		return true;
	}

	if (placeholderPattern.test(blockToString(blocks))) {
		return "This looks like placeholder text (lorem ipsum). Replace it before publishing.";
	}

	return true;
};

/**
 * Warns when a tag is not used by any recipe. The website skips such tags, so a typo here
 * silently hides the featured tag.
 */
export const warnOnUnusedTag: CustomValidator<string | undefined> = async (tag, context) => {
	const trimmed = tag?.trim();
	if (!trimmed) {
		return true;
	}

	const client = context.getClient({ apiVersion });
	const count = await client.fetch<number>(tagUsageQuery, { recipeTag: trimmed });

	if (count > 0) {
		return true;
	}

	return `No recipe uses the tag "${trimmed}", so it will not show on the site. Tags must match exactly, including case.`;
};

/**
 * Checks the shape of an ingredient amount. The website turns decimals into fractions for units
 * shown as fractions and scales amounts, so the amount has to be something it can read. The grammar
 * lives in @ryan-bakes/recipe-scaling, shared with the website.
 */
export const validateAmount: CustomValidator<string | undefined> = (amount) => {
	return checkAmountText(amount) ?? true;
};

const servesPattern = /^(\d+)(?:\s*-\s*(\d+))?$/;

/** Checks that servings are a whole number or a low-high range such as 4-6. */
export const validateServes: CustomValidator<string | undefined> = (serves) => {
	const trimmed = serves?.trim();
	if (!trimmed) {
		return true;
	}

	const match = servesPattern.exec(trimmed);
	if (!match) {
		return "Use a whole number such as 4, or a range such as 4-6.";
	}

	const [, low, high] = match;
	if (high !== undefined && Number(high) <= Number(low)) {
		return `Put the smaller number first, e.g. ${high}-${low}.`;
	}

	return true;
};

type DocumentWithSteps = { steps?: unknown } | undefined;

function stepCount(document: unknown): number {
	const steps = (document as DocumentWithSteps)?.steps;
	return Array.isArray(steps) ? steps.length : 0;
}

/**
 * Errors when an ingredient points at a step that does not exist. The website matches ingredients
 * to steps by number, so a wrong number hides the ingredient from that step.
 */
export const validateUsedInSteps: CustomValidator<number[] | undefined> = (used, context) => {
	if (!Array.isArray(used) || used.length === 0) {
		return true;
	}

	const count = stepCount(context.document);
	const missing = used.filter((n) => !Number.isInteger(n) || n < 1 || n > count);
	if (missing.length === 0) {
		return true;
	}

	const label = missing.length > 1 ? `Steps ${missing.join(", ")} do not exist` : `Step ${missing[0]} does not exist`;
	return `${label}. This recipe has ${count} step${count === 1 ? "" : "s"}. Untick it or add the step.`;
};

/** Warns when an ingredient is not linked to any step, so it never shows next to a step. */
export const warnOnUnusedIngredient: CustomValidator<number[] | undefined> = (used) => {
	if (Array.isArray(used) && used.length > 0) {
		return true;
	}

	return "Not used in any step yet, so it only shows in the ingredient list.";
};

/** Warns when the bake time is longer than the total time. */
export const warnOnBakeTimeOverTotal: CustomValidator<number | undefined> = (bakeTime, context) => {
	const total = (context.document as { totalTime?: unknown } | undefined)?.totalTime;
	if (typeof bakeTime !== "number" || typeof total !== "number") {
		return true;
	}

	if (bakeTime > total) {
		return `Bake time (${bakeTime} min) is longer than the total time (${total} min).`;
	}

	return true;
};

const duplicateUnitQuery = `count(*[_type == "unit" && lower(name) == lower($name) && !(_id in [$draftId, $publishedId]) && !(_id in path("versions.**"))])`;

/** Warns when another unit already has the same name, so ingredients don't end up split across copies. */
export const warnOnDuplicateUnit: CustomValidator<string | undefined> = async (name, context) => {
	const trimmed = name?.trim();
	const id = context.document?._id;
	if (!trimmed || !id) {
		return true;
	}

	const publishedId = id.replace(/^drafts\./, "");
	const client = context.getClient({ apiVersion });
	const count = await client.fetch<number>(duplicateUnitQuery, {
		name: trimmed,
		draftId: `drafts.${publishedId}`,
		publishedId,
	});

	if (count > 0) {
		return `Another unit is already called "${trimmed}". Reuse it instead of adding a copy.`;
	}

	return true;
};

type ScalingDocument = { scaling?: { enabled?: unknown } } | undefined;

/** True when the recipe being edited has scaling turned on. Studio passes the whole document. */
export function isScalingEnabled(document: unknown): boolean {
	return (document as ScalingDocument)?.scaling?.enabled === true;
}

type IngredientParent = { scaling?: { behaviour?: unknown } } | undefined;

/**
 * Warns about amounts that only made sense unscaled: "0" stood in for "to taste", and stays 0 when
 * the recipe is scaled. Only checked once the recipe turns scaling on, and cleared once the
 * ingredient's behaviour is To taste.
 */
export const warnOnScalingSentinel: CustomValidator<string | undefined> = (amount, context) => {
	if (!isScalingEnabled(context.document)) {
		return true;
	}

	if ((context.parent as IngredientParent)?.scaling?.behaviour === "toTaste") {
		return true;
	}

	if (amount?.trim() === "0") {
		return "Scaling is on: set Scaling to To taste instead of using 0, which never changes when scaled.";
	}

	return true;
};

type Reference = { _ref?: unknown } | undefined;

type RecipeScaling =
	| {
			enabled?: unknown;
			growth?: unknown;
			baseVessel?: Reference;
			batchVolume?: unknown;
			multipliers?: unknown;
			sizeBasis?: unknown;
			vesselOptions?: Array<{ vessel?: Reference; factor?: unknown } | undefined>;
	  }
	| undefined;

type VesselDocument = {
	_id: string;
	name?: string;
	shape?: string;
	diameter?: number;
	bottomDiameter?: number;
	length?: number;
	width?: number;
	bottomLength?: number;
	bottomWidth?: number;
	depth?: number;
	capacity?: number;
	maxFill?: number;
	owned?: number;
};

const vesselsQuery = `*[_id in $ids]{_id, name, shape, diameter, bottomDiameter, length, width, bottomLength, bottomWidth, depth, capacity, maxFill, owned}`;

function refId(reference: Reference): string | undefined {
	const id = reference?._ref;
	return typeof id === "string" && id.length > 0 ? id : undefined;
}

/** Pan geometry from a vessel document, or undefined when its size isn't filled in. */
export function vesselDimensions(vessel: VesselDocument): VesselDimensions | undefined {
	return toVesselDimensions(vessel);
}

function formatMultiplier(value: number): string {
	return `${Number(value.toFixed(2))}x`;
}

/**
 * Checks a recipe's scaling setup against its pans: batch sizes that need more pans than you own, or
 * that would overfill the pot, and volume comparisons with a pan that has no depth. Warnings only.
 */
export const validateScalingSetup: CustomValidator<RecipeScaling> = async (scaling, context) => {
	if (scaling?.enabled !== true) {
		return true;
	}

	const multipliers = (Array.isArray(scaling.multipliers) ? scaling.multipliers : []).filter(
		(value): value is number => typeof value === "number" && value > 0,
	);
	if (multipliers.length === 0) {
		return "Pick at least one batch size.";
	}
	if (!multipliers.includes(1)) {
		return "Include 1x so readers can get back to the recipe as written.";
	}

	const baseId = refId(scaling.baseVessel);
	if (!baseId && scaling.growth === "sameVessel") {
		return "Pick the pot this recipe is made in, so batch sizes can be capped.";
	}

	const options = (scaling.vesselOptions ?? []).flatMap((option) => {
		const id = refId(option?.vessel);
		return id ? [{ id, overridden: typeof option?.factor === "number" && option.factor > 0 }] : [];
	});
	const ids = [baseId, ...options.map((option) => option.id)].filter((id): id is string => id !== undefined);
	if (ids.length === 0) {
		return true;
	}

	const client = context.getClient({ apiVersion });
	const vessels = await client.fetch<VesselDocument[]>(vesselsQuery, {
		ids: ids.flatMap((id) => [id, `drafts.${id}`]),
	});
	// A draft holds the newest values, so it wins over the published vessel whatever order they come back in.
	const byId = new Map<string, VesselDocument>();
	for (const vessel of vessels) {
		const id = vessel._id.replace(/^drafts\./, "");
		if (vessel._id.startsWith("drafts.") || !byId.has(id)) {
			byId.set(id, vessel);
		}
	}
	const base = baseId ? byId.get(baseId) : undefined;
	const largest = Math.max(...multipliers);

	// With no base pan the recipe as written takes any batch, so there is nothing to count.
	if (base && scaling.growth === "addVessels") {
		// The site offers each batch only in the pans you own enough of, so the largest batch needs just
		// one pan, the recipe's own or another option, that you have that many of. Like the site, count
		// only options it can size: one with its own factor, or one whose size it can compare.
		const pans = Math.round(largest);
		const baseSized = vesselDimensions(base) !== undefined;
		const alternatives = options.flatMap((option) => {
			const vessel = byId.get(option.id);
			if (!vessel || option.id === baseId) {
				return [];
			}
			return option.overridden || (baseSized && vesselDimensions(vessel) !== undefined) ? [vessel] : [];
		});
		const candidates = [base, ...alternatives];
		const ownedOf = (vessel: VesselDocument) => (typeof vessel.owned === "number" ? vessel.owned : 1);
		if (!candidates.some((vessel) => ownedOf(vessel) >= pans)) {
			if (candidates.length === 1) {
				return `${formatMultiplier(largest)} needs ${pans} of ${base.name ?? "the base pan"}, and you own ${ownedOf(base)}.`;
			}
			const most = Math.max(...candidates.map(ownedOf));
			return `${formatMultiplier(largest)} needs ${pans} of one pan, and you own at most ${most} of any pan here.`;
		}
	}

	if (scaling.growth === "sameVessel") {
		if (!base) {
			return "The pot this recipe is made in couldn't be found. Pick it again.";
		}
		if (!(typeof scaling.batchVolume === "number" && scaling.batchVolume > 0)) {
			return "Fill in the batch volume, so batch sizes can be checked against the pot.";
		}
		const dimensions = vesselDimensions(base);
		const capacity =
			typeof base.capacity === "number" && base.capacity > 0
				? base.capacity
				: dimensions?.depth
					? volumeQuarts(dimensions)
					: undefined;
		if (capacity === undefined) {
			return `Give ${base.name ?? "the pot"} a capacity, or its size and depth, so batch sizes can be capped.`;
		}
		const fillPercent = typeof base.maxFill === "number" ? base.maxFill : 75;
		const cap = maxBatchMultiplier({
			capacityQuarts: capacity,
			maxFill: fillPercent / 100,
			batchVolumeQuarts: scaling.batchVolume,
		});
		const tooBig = multipliers.filter((value) => value > cap);
		if (tooBig.length > 0) {
			return `${tooBig.map(formatMultiplier).join(", ")} would fill ${base.name ?? "the pot"} past its ${fillPercent}% limit. It fits up to about ${formatMultiplier(cap)}.`;
		}
	}

	// Only pans compared by size need a depth: an option with its own factor skips the size math, and
	// the base pan matters only when some option is compared against it.
	const comparedIds = options.filter((option) => !option.overridden).map((option) => option.id);
	if (comparedIds.length > 0 && !base) {
		return "Pick the base pan, so the other pans can be sized against it, or give each other pan its own factor.";
	}

	if (scaling.sizeBasis === "volume" && comparedIds.length > 0) {
		const missingDepth = [baseId, ...comparedIds]
			.map((id) => (id ? byId.get(id) : undefined))
			.find((vessel) => vessel !== undefined && !(typeof vessel.depth === "number" && vessel.depth > 0));
		if (missingDepth) {
			return `Comparing pans by volume needs a depth on ${missingDepth.name ?? "every pan"}.`;
		}
	}

	return true;
};

const quantityUnits = new Set([
	"g",
	"gram",
	"grams",
	"kg",
	"oz",
	"ounce",
	"ounces",
	"lb",
	"lbs",
	"pound",
	"pounds",
	"tsp",
	"teaspoon",
	"teaspoons",
	"tbsp",
	"tablespoon",
	"tablespoons",
	"cup",
	"cups",
	"ml",
	"qt",
	"quart",
	"quarts",
]);
const numberToken = /^\d+(?:[./]\d+)?$/;
const numberWithUnitToken = /^(\d+(?:[./]\d+)?)([a-z]+)$/;
const leadingPunctuation = new Set(["(", "[", '"', "'", "\u201c", "\u2018"]);
const trailingPunctuation = new Set([".", ",", ";", ":", ")", "]", "!", "?", '"', "'", "\u201d", "\u2019"]);

function trimPunctuation(word: string): string {
	let start = 0;
	let end = word.length;
	while (start < end && leadingPunctuation.has(word.charAt(start))) {
		start += 1;
	}
	while (end > start && trailingPunctuation.has(word.charAt(end - 1))) {
		end -= 1;
	}
	return word.slice(start, end);
}

/**
 * Finds the first amount written in prose, such as "300 g" or "2 cups". Works word by word instead of
 * with one regular expression, so long text can't make it slow.
 */
export function findQuantityInText(text: string): string | undefined {
	const words = text
		.split(/\s+/)
		.map((word) => trimPunctuation(word).toLowerCase())
		.filter((word) => word.length > 0);

	for (const [index, word] of words.entries()) {
		const joined = numberWithUnitToken.exec(word);
		if (joined?.[2] && quantityUnits.has(joined[2])) {
			return word;
		}

		const next = words[index + 1];
		if (next !== undefined && numberToken.test(word) && quantityUnits.has(next)) {
			return `${word} ${next}`;
		}
	}

	return undefined;
}

type StepWithContent = { content?: Array<{ _type?: string; text?: unknown } | undefined> } | undefined;

/**
 * Warns when a step's text spells out an amount ("add the 300 g of flour"). Step text never scales,
 * so a scaled recipe would contradict itself. Only checked once the recipe turns scaling on.
 */
export const warnOnStepQuantities: CustomValidator<unknown[] | undefined> = (steps, context) => {
	if (!isScalingEnabled(context.document) || !Array.isArray(steps)) {
		return true;
	}

	for (const [index, step] of (steps as StepWithContent[]).entries()) {
		for (const block of step?.content ?? []) {
			if (block?._type !== "textSection" || !Array.isArray(block.text)) {
				continue;
			}
			const found = findQuantityInText(blockToString(block.text));
			if (found) {
				return `Step ${index + 1} mentions "${found}". Amounts in step text don't scale, so move it to the ingredient list or word the step without it.`;
			}
		}
	}

	return true;
};
