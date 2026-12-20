import type { Amount } from "./amount";

/**
 * How one ingredient responds to scaling.
 *
 * - `linear`: amount times the scale factor. The default, and right for weighed salt and yeast.
 * - `perVessel`: follows the number of pans and their bottom area, not the batch (pan oil).
 * - `fixed`: never changes (a bay leaf, an optional garnish).
 * - `startLow`: a range from about 75% of linear up to linear, for heat and strong spice.
 * - `toTaste`: shows no amount.
 */
export type Behaviour = "linear" | "perVessel" | "fixed" | "startLow" | "toTaste";

/** How a bigger batch is made: more pans, or more in the same pot. */
export type Growth = "addVessels" | "sameVessel";

export type ScaleContext = Readonly<{
	/** The batch multiplier the reader picked: 0.5, 1, 1.5, 2, 3 or 4. */
	multiplier: number;
	/** How many pans the batch is made in. */
	vesselCount: number;
	/** Target pan compared with the base pan (area or volume); 1 when the pan is unchanged. */
	sizeFactor: number;
	/** Target pan bottom compared with the base pan bottom; 1 when the pan is unchanged. */
	bottomAreaFactor: number;
}>;

export const unscaledContext: ScaleContext = { multiplier: 1, vesselCount: 1, sizeFactor: 1, bottomAreaFactor: 1 };

export type ScaleChoice = Readonly<{
	growth: Growth;
	multiplier: number;
	sizeFactor?: number | undefined;
	bottomAreaFactor?: number | undefined;
}>;

/**
 * Builds the context for a batch and pan choice. With `addVessels` a 2x batch is made in two pans; with
 * `sameVessel` it stays in one pot. A half batch in `addVessels` still uses one pan.
 */
export function buildScaleContext({
	growth,
	multiplier,
	sizeFactor = 1,
	bottomAreaFactor = 1,
}: ScaleChoice): ScaleContext {
	const vesselCount = growth === "addVessels" ? Math.max(1, Math.round(multiplier)) : 1;
	return { multiplier, vesselCount, sizeFactor, bottomAreaFactor };
}

/** The factor a linear ingredient is multiplied by. */
export function linearFactor(context: ScaleContext): number {
	return context.multiplier * context.sizeFactor;
}

/** The factor a per-pan ingredient is multiplied by. */
export function perVesselFactor(context: ScaleContext): number {
	return context.vesselCount * context.bottomAreaFactor;
}

// Start low begins at this share of the linear amount.
const startLowShare = 0.75;

/** A scaled amount: the same shapes as an editor's amount, plus `none` for "to taste". */
export type ScaledAmount = Amount | Readonly<{ kind: "none" }>;

function multiply(amount: Amount, factor: number): Amount {
	switch (amount.kind) {
		case "quantity": {
			return { kind: "quantity", value: amount.value * factor };
		}
		case "range": {
			return { kind: "range", low: amount.low * factor, high: amount.high * factor };
		}
		default: {
			return amount;
		}
	}
}

/**
 * Scales one amount. Words such as "Pinch" and empty amounts come back unchanged, whatever the behaviour.
 * Results are unrounded; round them for display with `roundAmount`.
 */
export function scaleAmount(amount: Amount, behaviour: Behaviour, context: ScaleContext): ScaledAmount {
	switch (behaviour) {
		case "toTaste": {
			return { kind: "none" };
		}
		case "fixed": {
			return amount;
		}
		case "linear": {
			return multiply(amount, linearFactor(context));
		}
		case "perVessel": {
			return multiply(amount, perVesselFactor(context));
		}
		case "startLow": {
			const factor = linearFactor(context);
			if (factor <= 1) {
				return multiply(amount, factor);
			}
			if (amount.kind === "quantity") {
				return { kind: "range", low: amount.value * factor * startLowShare, high: amount.value * factor };
			}
			if (amount.kind === "range") {
				return { kind: "range", low: amount.low * factor * startLowShare, high: amount.high * factor };
			}
			return amount;
		}
	}
}

/**
 * Scales a serving count or range ("4", "4-6") and rounds to whole servings. Returns the text unchanged
 * when it isn't a number or a range.
 */
export function scaleServings(serves: string, factor: number): string {
	const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(serves.trim());
	if (!match) {
		return serves;
	}

	const [, low, high] = match;
	const scale = (value: string | undefined): number => Math.max(1, Math.round(Number(value) * factor));
	return high === undefined ? String(scale(low)) : `${scale(low)}-${scale(high)}`;
}
