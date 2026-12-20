import type { RoundingRule } from "../rounding";
import type { Behaviour, Growth } from "../scale";
import type { SizeBasis, VesselFields } from "../vessel";

/*
 * Inputs: the parts of the Sanity documents the model reads. Shaped so the generated Sanity types fit
 * them as they are, without the package depending on those types.
 */

type Reference = Readonly<{ _ref: string }>;

export type ScalingUnit = Readonly<{
	_id: string;
	name?: string | undefined;
	abbreviation?: string | undefined;
	display?: "Fraction" | "Decimal" | undefined;
	noUnit?: boolean | undefined;
	noCount?: boolean | undefined;
	kind?: "weight" | "volume" | "count" | "none" | undefined;
	milliliters?: number | undefined;
	/** Grams in one, for weight units. Optional: grams, ounces, pounds and kilograms are known by name. */
	grams?: number | undefined;
	rounding?: RoundingRule | undefined;
}>;

export type ScalingIngredient = Readonly<{
	_key: string;
	name?: string | undefined;
	amount?: string | undefined;
	unit?: Reference | undefined;
	scaling?:
		| Readonly<{
				behaviour?: Behaviour | undefined;
				gramsEach?: number | undefined;
				/** How much one cup of the ingredient weighs, so cups can show as grams and back. */
				gramsPerCup?: number | undefined;
				/** A shared ingredient weight, used where the line sets no grams per cup or grams each of its own. */
				weight?: Reference | undefined;
		  }>
		| undefined;
}>;

/** A shared ingredient weight: what a cup of the ingredient, or one counted item, weighs. */
export type ScalingWeight = Readonly<{
	_id: string;
	name?: string | undefined;
	gramsPerCup?: number | undefined;
	gramsEach?: number | undefined;
	/** The source's range, when it gave one; grams per cup or each is then its midpoint. */
	gramsMin?: number | undefined;
	gramsMax?: number | undefined;
}>;

export type ScalingVessel = VesselFields &
	Readonly<{
		_id: string;
		name?: string | undefined;
		slug?: Readonly<{ current?: string | undefined }> | undefined;
		capacity?: number | undefined;
		maxFill?: number | undefined;
		owned?: number | undefined;
	}>;

export type RecipeScalingSettings = Readonly<{
	enabled?: boolean | undefined;
	growth?: Growth | undefined;
	baseVessel?: Reference | undefined;
	batchVolume?: number | undefined;
	multipliers?: ReadonlyArray<number> | undefined;
	sizeBasis?: SizeBasis | undefined;
	vesselOptions?:
		| ReadonlyArray<
				Readonly<{ vessel?: Reference | undefined; factor?: number | undefined; note?: string | undefined }>
		  >
		| undefined;
	note?: string | undefined;
}>;

export type ScalingRecipe = Readonly<{
	serves?: string | undefined;
	ingredients?: ReadonlyArray<ScalingIngredient> | undefined;
	scaling?: RecipeScalingSettings | undefined;
}>;

/*
 * Output: the precomputed batch and pan choices for one recipe, as plain data, so every choice renders
 * without fetching.
 */
/** One ingredient's amount for one choice, ready to print. */
export type ScaledLine = Readonly<{
	/** The number or range as text ("1 1/2", "300", "2-3"), or the editor's word ("Pinch"). */
	amount: string;
	display: "Fraction" | "Decimal";
	unitName: string;
	unitAbbreviation: string;
	showAmount: boolean;
	showUnit: boolean;
	/** Rounding moved a count by more than 1%, so the page says "about". */
	approximate: boolean;
	/** The ingredient scales to "to taste" and shows no amount. */
	toTaste: boolean;
	/** The weight of a rounded count, such as "72 g" for 1.44 eggs. */
	grams?: string | undefined;
	/** The same amount in grams or in cups and spoons, where the ingredient has what the conversion needs. */
	alternates?: LineAlternates | undefined;
}>;

/** The measuring systems a reader can switch the ingredient list to, besides the recipe as written. */
export type UnitSystem = "grams" | "volume";

/** One ingredient's amount in each other measuring system it converts to. */
export type LineAlternates = Readonly<Partial<Record<UnitSystem, ScaledLine>>>;

export type ScaleVariant = Readonly<{
	key: string;
	multiplier: number;
	/** The other pan's slug, or undefined for the recipe's own pan. */
	panSlug: string | undefined;
	/** The recipe as written: 1x in its own pan. */
	isBase: boolean;
	/** How many pans the batch is made in. */
	pans: number;
	/** Printed amounts by ingredient key. */
	lines: Readonly<Record<string, ScaledLine>>;
	/** What each ingredient's baker's math grams are multiplied by, by ingredient key. */
	factors: Readonly<Record<string, number>>;
	serves: string | undefined;
	notes: ReadonlyArray<string>;
}>;

export type PanChoice = Readonly<{ slug: string | undefined; label: string }>;

export type ScalingModel = Readonly<{
	multipliers: ReadonlyArray<number>;
	/** The recipe's own pan first. Only one entry when there is nothing else to pick. */
	pans: ReadonlyArray<PanChoice>;
	variants: Readonly<Record<string, ScaleVariant>>;
	baseKey: string;
}>;
