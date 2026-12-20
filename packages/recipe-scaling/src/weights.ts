import { parseQuantity } from "./amount";

/**
 * Shared ingredient weights: what a cup of an ingredient weighs, or one of a counted item. Read from
 * charts such as King Arthur's ("1/2 cup" weighs "57" grams) or typed in by hand, and used to switch
 * recipe amounts between cups and grams.
 */

// Cups in one of each US volume unit a weight chart uses, by the words charts write.
const cupsPerUnit: ReadonlyArray<Readonly<{ words: ReadonlyArray<string>; cups: number }>> = [
	{ words: ["cup", "cups", "c"], cups: 1 },
	{ words: ["tablespoon", "tablespoons", "tbsp", "tbs", "tbl"], cups: 1 / 16 },
	{ words: ["teaspoon", "teaspoons", "tsp"], cups: 1 / 48 },
	{ words: ["fluid ounce", "fluid ounces", "fl oz", "fl. oz."], cups: 1 / 8 },
	{ words: ["pint", "pints"], cups: 2 },
	{ words: ["quart", "quarts", "qt"], cups: 4 },
];

// A leading amount ("1", "1/2", "1 1/4", "2.5") and the words after it.
// Whitespace is collapsed to single spaces first, so one space separates them.
const measurePattern = /^(\d+ \d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?) (\S.*)$/;
// A gram figure or range as charts write it: "57", "140 to 170", "140-170", "140 - 170".
const gramsPattern = /^(\d+(?:\.\d+)?)(?:\s*(?:to|-|–)\s*(\d+(?:\.\d+)?))?$/;

/** What a weight chart's volume column measures: a volume in cups, or a counted item such as "1 large". */
export type Measure =
	Readonly<{ kind: "volume"; cups: number }> | Readonly<{ kind: "count"; count: number; label: string }>;

/**
 * Reads a chart's volume column. "8 tablespoons (1/2 cup)" is 1/2 cup, "1 large" is a count of 1.
 * Anything that is neither a US volume nor a plain count, like "1 sheet" with no number of items it
 * stands for, is read as a count; text with no leading number gives undefined.
 */
export function parseMeasure(text: string | undefined): Measure | undefined {
	const cleaned = (text ?? "").replace(/\s+/g, " ").trim();
	// The words before any parentheses say what was measured; "(about 2 cups)" only explains it.
	const lead = cleaned.replace(/\s*\(.*$/, "").trim();
	const match = measurePattern.exec(lead);
	if (!match) {
		return undefined;
	}
	const [, amountText, wordsText] = match;
	const amount = amountText === undefined ? undefined : parseQuantity(amountText);
	const words = (wordsText ?? "").toLowerCase().trim();
	if (amount === undefined || amount <= 0 || words.length === 0) {
		return undefined;
	}
	for (const unit of cupsPerUnit) {
		if (unit.words.some((word) => words === word || words.startsWith(`${word} `))) {
			return { kind: "volume", cups: amount * unit.cups };
		}
	}
	return { kind: "count", count: amount, label: words };
}

export type GramsRange = Readonly<{ min: number; max: number }>;

/** Reads a chart's grams column: a number or a range such as "140 to 170". */
export function parseGrams(value: string | number | undefined): GramsRange | undefined {
	if (typeof value === "number") {
		return Number.isFinite(value) && value > 0 ? { min: value, max: value } : undefined;
	}
	const match = gramsPattern.exec((value ?? "").trim());
	if (!match) {
		return undefined;
	}
	const min = Number(match[1]);
	const max = match[2] === undefined ? min : Number(match[2]);
	if (!(min > 0) || !(max >= min)) {
		return undefined;
	}
	return { min, max };
}

/** The values a recipe line converts with, worked out from one chart row. */
export type WeightValues = Readonly<{
	gramsPerCup?: number | undefined;
	gramsEach?: number | undefined;
	/** The chart gave a range, so conversions print "about". */
	approximate: boolean;
}>;

function round(value: number): number {
	return Number(value.toFixed(value < 10 ? 2 : 1));
}

/**
 * Works out grams per cup, or grams each, from a chart row. A range uses its midpoint. A row that
 * measures a count of more than one ("6 crackers" weighing 28 g) gives grams for one.
 */
export function weightValues(volume: string | undefined, grams: string | number | undefined): WeightValues | undefined {
	const measure = parseMeasure(volume);
	const range = parseGrams(grams);
	if (!measure || !range) {
		return undefined;
	}
	const midpoint = (range.min + range.max) / 2;
	const approximate = range.max > range.min;
	if (measure.kind === "volume") {
		return { gramsPerCup: round(midpoint / measure.cups), approximate };
	}
	return { gramsEach: round(midpoint / measure.count), approximate };
}
