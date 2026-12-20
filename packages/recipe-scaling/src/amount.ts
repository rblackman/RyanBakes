// A single quantity: "2", "0.25", ".5", "1/2" or "1 1/2".
const quantitySource = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?|\.\d+)`;
const numericAmountPattern = new RegExp(String.raw`^(${quantitySource})(?:\s*-\s*(${quantitySource}))?$`);
const mixedNumberPattern = /^(\d+)\s+(\d+)\/(\d+)$/;
const fractionOnlyPattern = /^(\d+)\/(\d+)$/;
const wordAmountPattern = /^[A-Za-z][A-Za-z\s'-]*$/;
// The fraction in one quantity: "1/2" or the "1/2" of "1 1/2".
const fractionPartPattern = /^(?:\d+\s+)?(\d+)\/(\d+)$/;
const commaDecimalPattern = /^\d+,\d+$/;
const unitInAmountPattern = /^[\d\s./-]+[A-Za-z]/;

/** The help line Studio shows when an amount can't be read. */
export const amountHelp = "Use a number (2, 0.25), a fraction (1/2, 1 1/2), a range (2-3) or a word such as Pinch.";

/**
 * An ingredient amount as the editor typed it, read into a shape that can be scaled.
 * `text` covers words ("Pinch") and anything else that isn't a number or a range; it never scales.
 */
export type Amount =
	| Readonly<{ kind: "empty" }>
	| Readonly<{ kind: "quantity"; value: number }>
	| Readonly<{ kind: "range"; low: number; high: number }>
	| Readonly<{ kind: "text"; text: string }>;

/**
 * Reads one quantity ("2", "0.25", ".5", "1/2", "1 1/2") as a number. Returns undefined for anything
 * else, including a fraction that divides by zero.
 */
export function parseQuantity(text: string): number | undefined {
	const trimmed = text.trim();

	const mixed = mixedNumberPattern.exec(trimmed);
	if (mixed) {
		const [, whole, numerator, denominator] = mixed;
		if (Number(denominator) === 0) {
			return undefined;
		}
		return Number(whole) + Number(numerator) / Number(denominator);
	}

	const fraction = fractionOnlyPattern.exec(trimmed);
	if (fraction) {
		const [, numerator, denominator] = fraction;
		if (Number(denominator) === 0) {
			return undefined;
		}
		return Number(numerator) / Number(denominator);
	}

	if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
		return undefined;
	}

	const value = Number(trimmed);
	return Number.isFinite(value) ? value : undefined;
}

/**
 * Reads an ingredient amount string. Numbers, fractions and mixed numbers become a quantity, "2-3"
 * or "1 - 2" a range, an empty string `empty`, and anything else (words, unreadable input) `text`.
 */
export function parseAmount(raw: string | null | undefined): Amount {
	const trimmed = raw?.trim() ?? "";
	if (trimmed.length === 0) {
		return { kind: "empty" };
	}

	const match = numericAmountPattern.exec(trimmed);
	if (!match) {
		return { kind: "text", text: trimmed };
	}

	const [, lowText, highText] = match;
	const low = lowText === undefined ? undefined : parseQuantity(lowText);
	if (low === undefined) {
		return { kind: "text", text: trimmed };
	}

	if (highText === undefined) {
		return { kind: "quantity", value: low };
	}

	const high = parseQuantity(highText);
	if (high === undefined) {
		return { kind: "text", text: trimmed };
	}

	return { kind: "range", low, high };
}

/**
 * Checks the shape of an amount the way Studio validation reports it. Returns the problem to show,
 * or undefined when the amount is fine (including empty, which the required rule handles).
 */
export function checkAmountText(raw: string | null | undefined): string | undefined {
	const trimmed = raw?.trim();
	if (!trimmed) {
		return undefined;
	}

	if (commaDecimalPattern.test(trimmed)) {
		return `Use a dot for decimals, e.g. ${trimmed.replace(",", ".")}.`;
	}

	if (wordAmountPattern.test(trimmed)) {
		return undefined;
	}

	const match = numericAmountPattern.exec(trimmed);
	if (!match) {
		if (unitInAmountPattern.test(trimmed)) {
			return `Put the unit in the Unit field, not in the amount. ${amountHelp}`;
		}
		return amountHelp;
	}

	// Check each side of the range with an anchored pattern; an unanchored global search for "n/d" is
	// quadratic on long runs of digits.
	for (const part of [match[1], match[2]]) {
		const fraction = part === undefined ? null : fractionPartPattern.exec(part);
		if (fraction && Number(fraction[2]) === 0) {
			return `${fraction[1]}/${fraction[2]} divides by zero.`;
		}
	}

	return undefined;
}
