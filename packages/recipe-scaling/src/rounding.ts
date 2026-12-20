/**
 * How a scaled number is rounded so a cook can measure it.
 *
 * - `grams`: 0.1 g under 10 g (yeast, salt), whole grams from 10 g up.
 * - `tenths`: one decimal (ounces).
 * - `eighths`: nearest 1/8 (teaspoons, tablespoons).
 * - `quarters`: nearest 1/4 (cups).
 * - `count`: things counted whole (eggs, cloves, cans): nearest 1/2 under 3, whole from 3 up.
 * - `none`: left as computed.
 */
export type RoundingRule = "grams" | "tenths" | "eighths" | "quarters" | "count" | "none";

export type RoundedValue = Readonly<{
	value: number;
	/** True when rounding moved a count by more than 1%, so the page can say "about". */
	approximate: boolean;
}>;

// A count off by more than this share of itself is shown as "about".
const approximateThreshold = 0.01;

function roundTo(value: number, step: number): number {
	// Dividing by a decimal step leaves floating point noise (1.15 / 0.1 is 11.499999999999998), which
	// would round halfway amounts down. Trim the noise before rounding.
	return Math.round(Number((value / step).toFixed(9))) * step;
}

/** Rounds to the step, but never turns a positive amount into zero: the smallest result is one step. */
function roundUpFromZero(value: number, step: number): number {
	const rounded = roundTo(value, step);
	return value > 0 && rounded === 0 ? step : rounded;
}

// Removes floating point noise such as 4.300000000000001 so equality checks and display stay clean.
function clean(value: number): number {
	return Number(value.toFixed(6));
}

export function roundAmount(value: number, rule: RoundingRule): RoundedValue {
	if (!Number.isFinite(value) || value <= 0) {
		return { value: Number.isFinite(value) ? Math.max(value, 0) : 0, approximate: false };
	}

	switch (rule) {
		case "grams": {
			const step = value < 10 ? 0.1 : 1;
			return { value: clean(roundUpFromZero(value, step)), approximate: false };
		}
		case "tenths": {
			return { value: clean(roundUpFromZero(value, 0.1)), approximate: false };
		}
		case "eighths": {
			return { value: clean(roundUpFromZero(value, 1 / 8)), approximate: false };
		}
		case "quarters": {
			return { value: clean(roundUpFromZero(value, 1 / 4)), approximate: false };
		}
		case "count": {
			const step = value < 3 ? 0.5 : 1;
			const rounded = clean(roundUpFromZero(value, step));
			return { value: rounded, approximate: Math.abs(rounded - value) / value > approximateThreshold };
		}
		case "none": {
			return { value, approximate: false };
		}
	}
}
