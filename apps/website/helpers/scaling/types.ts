/**
 * The precomputed batch and pan choices for one recipe. Built on the server and handed to the page's
 * client components as plain data, so every choice renders without fetching.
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
}>;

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
