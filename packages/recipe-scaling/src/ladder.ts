/**
 * One rung of a volume ladder such as teaspoon, tablespoon, cup. `increments` are the steps an amount
 * may snap to in that unit (cups take quarters and thirds); `minimum` is the smallest amount worth
 * showing in it (below 1 Tbsp, teaspoons read better).
 */
export type LadderStep = Readonly<{
	id: string;
	milliliters: number;
	increments: ReadonlyArray<number>;
	minimum: number;
}>;

export type LadderAmount = Readonly<{ id: string; amount: number }>;

/** US kitchen volumes: 1 cup = 16 Tbsp = 48 tsp. */
export const usVolumeLadder: ReadonlyArray<LadderStep> = [
	{ id: "cup", milliliters: 236.5882365, increments: [1 / 4, 1 / 3], minimum: 1 / 4 },
	{ id: "tablespoon", milliliters: 14.78676478125, increments: [1 / 2], minimum: 1 },
	{ id: "teaspoon", milliliters: 4.92892159375, increments: [1 / 8], minimum: 1 / 8 },
];

// How far a snapped amount may sit from the exact one and still be used in a larger unit.
const defaultTolerance = 0.05;

type Snap = Readonly<{ amount: number; error: number }>;

function bestSnap(exact: number, increments: ReadonlyArray<number>): Snap | undefined {
	let best: Snap | undefined;
	for (const increment of increments) {
		const amount = Math.round(exact / increment) * increment;
		if (amount <= 0) {
			continue;
		}
		const error = Math.abs(amount - exact) / exact;
		if (best === undefined || error < best.error) {
			best = { amount: Number(amount.toFixed(6)), error };
		}
	}
	return best;
}

/**
 * Picks the largest unit on the ladder that shows a volume cleanly: 6 tsp becomes 2 Tbsp and 4 Tbsp
 * becomes 1/4 cup, but 5 Tbsp stays 5 Tbsp because no quarter or third of a cup is within 5%.
 * Falls back to the smallest unit, snapped to its increment.
 */
export function toLadder(
	milliliters: number,
	ladder: ReadonlyArray<LadderStep> = usVolumeLadder,
	tolerance: number = defaultTolerance,
): LadderAmount | undefined {
	if (!Number.isFinite(milliliters) || milliliters <= 0 || ladder.length === 0) {
		return undefined;
	}

	const steps = [...ladder].sort((a, b) => b.milliliters - a.milliliters);

	for (const step of steps) {
		const exact = milliliters / step.milliliters;
		if (exact < step.minimum * (1 - tolerance)) {
			continue;
		}

		const snap = bestSnap(exact, step.increments);
		if (snap && snap.error <= tolerance) {
			return { id: step.id, amount: snap.amount };
		}
	}

	const smallest = steps.at(-1);
	if (!smallest) {
		return undefined;
	}

	const exact = milliliters / smallest.milliliters;
	const snap = bestSnap(exact, smallest.increments);
	const fallback = smallest.increments[0] ?? 1;
	return { id: smallest.id, amount: snap?.amount ?? fallback };
}

/** Converts an amount in one ladder unit to milliliters, or undefined for an unknown unit id. */
export function toMilliliters(
	amount: number,
	unitId: string,
	ladder: ReadonlyArray<LadderStep> = usVolumeLadder,
): number | undefined {
	const step = ladder.find(({ id }) => id === unitId);
	return step ? amount * step.milliliters : undefined;
}
