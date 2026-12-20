/** One ingredient's weight inside a baker's math row. */
export type BakerPart = Readonly<{ ingredientKey: string; grams: number }>;

/**
 * One row of the baker's table. Ingredients with the same name and role are merged into one row; their
 * parts keep each ingredient's own weight, so the row can follow the reader's batch and pan choice.
 */
export type BakerPercentageEntry = Readonly<{
	name: string;
	parts: ReadonlyArray<BakerPart>;
	isFlour: boolean;
	countsTowardHydration: boolean;
	hydrationFactor: number;
	key: string;
}>;

/** A row with its weight for the current choice. */
export type WeighedEntry = BakerPercentageEntry & Readonly<{ grams: number }>;

/** Sums a row's parts, each multiplied by its ingredient's factor (1 when there is none). */
export function weigh(
	entries: ReadonlyArray<BakerPercentageEntry>,
	factors: Readonly<Record<string, number>> | undefined,
): WeighedEntry[] {
	return entries.map((entry) => ({
		...entry,
		grams: entry.parts.reduce((sum, { ingredientKey, grams }) => sum + grams * (factors?.[ingredientKey] ?? 1), 0),
	}));
}
