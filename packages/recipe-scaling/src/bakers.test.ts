import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	type DoughIngredient,
	type DoughLine,
	flourForDoughWeight,
	gramsForFlour,
	hydrationPercent,
	setPercent,
	toDoughLines,
	totalFlour,
} from "./bakers";

const dough: DoughIngredient[] = [
	{ key: "flour", grams: 500, isFlour: true, hydrationFactor: 0 },
	{ key: "water", grams: 350, isFlour: false, hydrationFactor: 1 },
	{ key: "milk", grams: 50, isFlour: false, hydrationFactor: 0.9 },
	{ key: "salt", grams: 10, isFlour: false, hydrationFactor: 0 },
];

function linesOf(ingredients: DoughIngredient[]): DoughLine[] {
	const lines = toDoughLines(ingredients);
	assert.ok(lines, "expected dough lines");
	return lines;
}

describe("toDoughLines", () => {
	it("expresses every ingredient as a percentage of the flour", () => {
		const lines = linesOf(dough);
		assert.deepEqual(
			lines.map(({ key, percent }) => [key, percent]),
			[
				["flour", 100],
				["water", 70],
				["milk", 10],
				["salt", 2],
			],
		);
	});

	it("needs flour to divide by", () => {
		assert.equal(toDoughLines([{ key: "water", grams: 100, isFlour: false, hydrationFactor: 1 }]), undefined);
		assert.equal(totalFlour([]), 0);
	});
});

describe("hydrationPercent", () => {
	it("counts each liquid by its hydration factor", () => {
		assert.equal(hydrationPercent(linesOf(dough)), 79);
	});
});

describe("gramsForFlour and flourForDoughWeight", () => {
	it("rebuilds the grams from a new flour weight", () => {
		const grams = gramsForFlour(linesOf(dough), 1000);
		assert.equal(grams.get("water"), 700);
		assert.equal(grams.get("salt"), 20);
	});

	it("finds the flour for a target dough weight", () => {
		assert.equal(flourForDoughWeight(linesOf(dough), 910), 500);
		assert.equal(flourForDoughWeight([], 910), undefined);
	});
});

describe("setPercent", () => {
	it("changes a non-flour line on its own", () => {
		const lines = setPercent(linesOf(dough), "water", 75);
		assert.equal(lines.find(({ key }) => key === "water")?.percent, 75);
		assert.equal(lines.find(({ key }) => key === "flour")?.percent, 100);
	});

	it("keeps flour at 100 by rebalancing the other flours", () => {
		const twoFlours = linesOf([
			{ key: "bread", grams: 400, isFlour: true, hydrationFactor: 0 },
			{ key: "rye", grams: 100, isFlour: true, hydrationFactor: 0 },
		]);
		const lines = setPercent(twoFlours, "rye", 30);
		assert.equal(lines.find(({ key }) => key === "rye")?.percent, 30);
		assert.equal(lines.find(({ key }) => key === "bread")?.percent, 70);
	});

	it("keeps a lone flour at 100", () => {
		const lines = setPercent(linesOf(dough), "flour", 80);
		assert.equal(lines.find(({ key }) => key === "flour")?.percent, 100);
	});
});
