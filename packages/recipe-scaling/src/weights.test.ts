import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseGrams, parseMeasure, weightValues } from "./weights";

describe("parseMeasure", () => {
	it("reads cups and spoons", () => {
		assert.deepEqual(parseMeasure("1 cup"), { kind: "volume", cups: 1 });
		assert.deepEqual(parseMeasure("1/4 cup"), { kind: "volume", cups: 0.25 });
		assert.deepEqual(parseMeasure("2 tablespoons"), { kind: "volume", cups: 0.125 });
		assert.deepEqual(parseMeasure("1/2 teaspoon"), { kind: "volume", cups: 1 / 96 });
		assert.deepEqual(parseMeasure("1 1/4 cups"), { kind: "volume", cups: 1.25 });
	});

	it("rejects compound measures and ranges, and keeps qualifiers", () => {
		assert.equal(parseMeasure("1 cup plus 2 tablespoons"), undefined);
		assert.equal(parseMeasure("2 to 3 cups"), undefined);
		assert.deepEqual(parseMeasure("1 cup, packed"), { kind: "volume", cups: 1 });
		assert.deepEqual(parseMeasure("1 cup sifted"), { kind: "volume", cups: 1 });
		assert.deepEqual(parseMeasure("1 tbsp."), { kind: "volume", cups: 1 / 16 });
		assert.equal(parseMeasure("4 oz."), undefined);
	});

	it("reads metric volumes", () => {
		const measure = parseMeasure("100 mL");
		assert.equal(measure?.kind, "volume");
		assert.ok(measure?.kind === "volume" && Math.abs(measure.cups - 100 / 236.5882365) < 1e-9);
	});

	it("goes by the words before any parentheses", () => {
		assert.deepEqual(parseMeasure("8 tablespoons (1/2 cup)"), { kind: "volume", cups: 0.5 });
		assert.deepEqual(parseMeasure("1 cup (6 to 7 crackers)"), { kind: "volume", cups: 1 });
	});

	it("reads counts and skips text with no number", () => {
		assert.deepEqual(parseMeasure("1 large"), { kind: "count", count: 1, label: "large" });
		assert.deepEqual(parseMeasure("2 sticks"), { kind: "count", count: 2, label: "sticks" });
		assert.equal(parseMeasure("a pinch"), undefined);
		assert.equal(parseMeasure("100 g"), undefined);
		assert.equal(parseMeasure("4 ounces"), undefined);
		assert.equal(parseMeasure(""), undefined);
	});
});

describe("parseGrams", () => {
	it("reads numbers and ranges", () => {
		assert.deepEqual(parseGrams("57"), { min: 57, max: 57 });
		assert.deepEqual(parseGrams("140 to 170"), { min: 140, max: 170 });
		assert.deepEqual(parseGrams("140-170"), { min: 140, max: 170 });
		assert.deepEqual(parseGrams(113), { min: 113, max: 113 });
		assert.equal(parseGrams("about 50"), undefined);
		assert.equal(parseGrams("170 to 140"), undefined);
	});
});

describe("weightValues", () => {
	it("works out grams per cup", () => {
		assert.deepEqual(weightValues("1/2 cup", "57"), { gramsPerCup: 114, approximate: false });
		assert.deepEqual(weightValues("8 tablespoons (1/2 cup)", 113), { gramsPerCup: 226, approximate: false });
		assert.deepEqual(weightValues("1 teaspoon", "4"), { gramsPerCup: 192, approximate: false });
	});

	it("uses the middle of a range and marks it approximate", () => {
		assert.deepEqual(weightValues("1 cup", "140 to 170"), { gramsPerCup: 155, approximate: true });
	});

	it("gives grams each for counts", () => {
		assert.deepEqual(weightValues("1 large", "50"), { gramsEach: 50, approximate: false });
		assert.deepEqual(weightValues("6 crackers", "28"), { gramsEach: 4.67, approximate: false });
		assert.deepEqual(weightValues("1000 poppy seeds", "0.4"), { gramsEach: 0.0004, approximate: false });
	});

	it("gives nothing without a measure or a weight", () => {
		assert.equal(weightValues("a handful", "30"), undefined);
		assert.equal(weightValues("1 cup", ""), undefined);
	});
});
