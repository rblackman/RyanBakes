/**
 * Baker's percentage math for the dough calculator. Every ingredient is a percentage of the total
 * flour weight, so flour always sums to 100.
 */

export type DoughIngredient = Readonly<{
	key: string;
	grams: number;
	isFlour: boolean;
	/** Share of the weight that counts as water, 0 to 1 (milk and eggs count partly). 0 when it isn't a liquid. */
	hydrationFactor: number;
}>;

export type DoughLine = Readonly<{
	key: string;
	percent: number;
	isFlour: boolean;
	hydrationFactor: number;
}>;

export function totalFlour(ingredients: ReadonlyArray<DoughIngredient>): number {
	return ingredients.reduce((sum, { grams, isFlour }) => (isFlour ? sum + grams : sum), 0);
}

/** Turns gram weights into percentages of the flour. Undefined when there is no flour to divide by. */
export function toDoughLines(ingredients: ReadonlyArray<DoughIngredient>): DoughLine[] | undefined {
	const flour = totalFlour(ingredients);
	if (flour <= 0) {
		return undefined;
	}

	return ingredients.map(({ key, grams, isFlour, hydrationFactor }) => ({
		key,
		percent: (grams / flour) * 100,
		isFlour,
		hydrationFactor,
	}));
}

/** Grams of each ingredient for a given flour weight. */
export function gramsForFlour(lines: ReadonlyArray<DoughLine>, flourGrams: number): Map<string, number> {
	return new Map(lines.map(({ key, percent }) => [key, (flourGrams * percent) / 100]));
}

/** The flour weight that makes a given total dough weight. Undefined when the percentages sum to nothing. */
export function flourForDoughWeight(lines: ReadonlyArray<DoughLine>, doughGrams: number): number | undefined {
	const totalPercent = lines.reduce((sum, { percent }) => sum + percent, 0);
	if (totalPercent <= 0) {
		return undefined;
	}
	return (doughGrams * 100) / totalPercent;
}

/** Hydration as a percentage of flour, counting each liquid by its hydration factor. */
export function hydrationPercent(lines: ReadonlyArray<DoughLine>): number {
	return lines.reduce(
		(sum, { percent, hydrationFactor, isFlour }) => (isFlour ? sum : sum + percent * hydrationFactor),
		0,
	);
}

/**
 * Applies a new percentage to one line and returns the updated lines. Flour lines keep summing to 100,
 * so changing a flour line's share rebalances the other flour lines in proportion.
 */
export function setPercent(lines: ReadonlyArray<DoughLine>, key: string, percent: number): DoughLine[] {
	const target = lines.find((line) => line.key === key);
	if (!target) {
		return [...lines];
	}

	if (!target.isFlour) {
		return lines.map((line) => (line.key === key ? { ...line, percent } : line));
	}

	const clamped = Math.min(Math.max(percent, 0), 100);
	const otherFlour = lines.filter((line) => line.isFlour && line.key !== key);
	const otherTotal = otherFlour.reduce((sum, line) => sum + line.percent, 0);
	const remaining = 100 - clamped;

	return lines.map((line) => {
		if (line.key === key) {
			return { ...line, percent: otherFlour.length === 0 ? 100 : clamped };
		}
		if (!line.isFlour) {
			return line;
		}
		const share = otherTotal > 0 ? line.percent / otherTotal : 1 / otherFlour.length;
		return { ...line, percent: remaining * share };
	});
}
