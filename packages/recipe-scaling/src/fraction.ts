/*
 * Decimal and fraction text for amounts. Shared by the website (fraction display, structured data)
 * and the scaling helpers, so a scaled amount reads the same way as one an editor typed.
 */

// Kitchen-friendly denominators, smallest first so the simplest match wins.
const denominators = [2, 3, 4, 8, 16] as const;

// How far a decimal may sit from a fraction and still be shown as it (covers 0.33 / 0.67 for thirds).
const tolerance = 0.01;

// A decimal number with digits after the point: "0.25", ".5", "1.75".
const decimalPattern = /\d*\.\d+/g;

function greatestCommonDivisor(a: number, b: number): number {
	let x = a;
	let y = b;
	while (y !== 0) {
		[x, y] = [y, x % y];
	}
	return x;
}

/**
 * Converts one decimal string to fraction text ("0.25" -> "1/4", "1.5" -> "1 1/2").
 * Returns the input unchanged when no common kitchen fraction is close enough (e.g. "0.3").
 */
export function decimalToFraction(decimal: string): string {
	const value = Number(decimal);
	if (!Number.isFinite(value) || value < 0) {
		return decimal;
	}

	const whole = Math.floor(value);
	const remainder = value - whole;

	if (remainder <= tolerance) {
		// Never show a nonzero amount as "0"; leave tiny amounts like "0.005" as entered.
		if (whole === 0 && value > 0) {
			return decimal;
		}
		return String(whole);
	}

	if (1 - remainder <= tolerance) {
		return String(whole + 1);
	}

	for (const denominator of denominators) {
		const numerator = Math.round(remainder * denominator);
		if (numerator <= 0 || numerator >= denominator) {
			continue;
		}

		if (Math.abs(numerator / denominator - remainder) <= tolerance) {
			const divisor = greatestCommonDivisor(numerator, denominator);
			const fraction = `${numerator / divisor}/${denominator / divisor}`;
			return whole > 0 ? `${whole} ${fraction}` : fraction;
		}
	}

	return decimal;
}

/**
 * Rewrites every decimal number inside an amount string as a fraction, leaving the rest as-is.
 * "0.25" -> "1/4", "1.5" -> "1 1/2", "1/2" -> "1/2", "Pinch" -> "Pinch".
 */
export function normalizeAmountToFractions(amount: string): string {
	return amount.replace(decimalPattern, (match) => decimalToFraction(match));
}

// A single fraction token such as "1/4" or "3/4".
const fractionPattern = /(\d+\/\d+)/;

export type AmountPart = Readonly<{ key: string; text: string }>;

/**
 * Normalizes decimals to fractions, then splits the amount into display parts so each fraction stands alone.
 * "1 1/2" -> ["1", "1/2"], "0.5-0.75" -> ["1/2", "-", "3/4"], "1 - 2" -> ["1", "-", "2"].
 */
export function splitAmountParts(amount: string): AmountPart[] {
	const texts = normalizeAmountToFractions(amount)
		.split(" ")
		.flatMap((word) => word.split(fractionPattern))
		.filter((text) => text.length > 0);

	return texts.map((text, position) => ({ key: `${position}-${text}`, text }));
}

/**
 * Writes a number as plain decimal text with at most `digits` decimals and no trailing zeros:
 * 2 -> "2", 0.375 -> "0.375", 4.3000000001 -> "4.3".
 */
export function toDecimalText(value: number, digits = 4): string {
	const fixed = value.toFixed(digits);
	return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

/**
 * Writes a number as kitchen fraction text when one is close enough: 1.5 -> "1 1/2", 0.125 -> "1/8".
 * Falls back to decimal text ("0.3") when no common fraction fits.
 */
export function formatAsFraction(value: number): string {
	return decimalToFraction(toDecimalText(value));
}
