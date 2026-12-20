import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildScaleContext, unscaledContext } from "@ryan-bakes/recipe-scaling";
import type { Ingredient, Recipe, Unit, Vessel } from "@ryan-bakes/sanity-types";
import { buildScalingModel, multiplierLabel, scaleLine, sizeNote, variantKey } from "./build-scaling-model";

function unit(id: string, fields: Partial<Unit>): Unit {
	return { _id: id, _type: "unit", _createdAt: "", _updatedAt: "", _rev: "", ...fields };
}

const gram = unit("gram", { name: "Gram", abbreviation: "g", display: "Decimal", kind: "weight", rounding: "grams" });
const tsp = unit("tsp", {
	name: "Teaspoon",
	abbreviation: "tsp",
	display: "Fraction",
	kind: "volume",
	rounding: "eighths",
	milliliters: 4.92892159375,
});
const tbsp = unit("tbsp", {
	name: "Tablespoon",
	abbreviation: "Tbsp",
	display: "Fraction",
	kind: "volume",
	rounding: "eighths",
	milliliters: 14.78676478125,
});
const large = unit("large", {
	name: "Large",
	abbreviation: "large",
	display: "Decimal",
	kind: "count",
	rounding: "count",
});
const units = [gram, tsp, tbsp, large];

function vessel(id: string, fields: Partial<Vessel>): Vessel {
	return { _id: id, _type: "vessel", _createdAt: "", _updatedAt: "", _rev: "", ...fields };
}

const lloyd = vessel("lloyd", {
	name: "Lloyd 12-inch",
	slug: { _type: "slug", current: "lloyd-12" },
	shape: "round",
	diameter: 12,
	owned: 2,
});
const detroit = vessel("detroit", {
	name: "Lloyd 10 × 14 Detroit",
	slug: { _type: "slug", current: "detroit" },
	shape: "rectangle",
	length: 14,
	width: 10,
	owned: 2,
});
const misen = vessel("misen", { name: "Misen Dutch oven", shape: "round", diameter: 10, capacity: 6, maxFill: 75 });

function ingredient(key: string, fields: Partial<Ingredient>): Ingredient & { _key: string } {
	return { _type: "ingredient", _key: key, ...fields };
}

function ref(id: string) {
	return { _type: "reference" as const, _ref: id };
}

const flour = ingredient("flour", { name: "Flour", amount: "345", unit: ref("gram") });
const oil = ingredient("oil", {
	name: "Olive oil",
	amount: "1",
	unit: ref("tbsp"),
	scaling: { behaviour: "perVessel" },
});
const salt = ingredient("salt", { name: "Salt", amount: "0", unit: ref("tsp"), scaling: { behaviour: "toTaste" } });

function recipe(scaling: Recipe["scaling"], ingredients = [flour, oil, salt]): Recipe {
	return {
		_id: "r",
		_type: "recipe",
		_createdAt: "",
		_updatedAt: "",
		_rev: "",
		serves: "4",
		ingredients,
		scaling,
	} as Recipe;
}

describe("scaleLine", () => {
	it("moves spoon amounts up the ladder", () => {
		const line = scaleLine(
			ingredient("x", { amount: "3", unit: ref("tsp") }),
			units,
			buildScaleContext({ growth: "sameVessel", multiplier: 2 }),
		);
		assert.equal(line.amount, "2");
		assert.equal(line.unitAbbreviation, "Tbsp");
	});

	it("rounds counts and gives their weight", () => {
		const eggs = ingredient("eggs", { amount: "1", unit: ref("large"), scaling: { gramsEach: 50 } });
		const line = scaleLine(eggs, units, buildScaleContext({ growth: "addVessels", multiplier: 1, sizeFactor: 1.44 }));
		assert.equal(line.amount, "1.5");
		assert.equal(line.approximate, true);
		assert.equal(line.grams, "72 g");
	});

	it("shows no amount for to taste and keeps words", () => {
		assert.equal(scaleLine(salt, units, unscaledContext).toTaste, true);
		const pinch = scaleLine(ingredient("p", { amount: "Pinch", unit: ref("tsp") }), units, unscaledContext);
		assert.equal(pinch.amount, "Pinch");
	});

	it("starts low with a range", () => {
		const chili = ingredient("c", { amount: "1", unit: ref("tsp"), scaling: { behaviour: "startLow" } });
		const line = scaleLine(chili, units, buildScaleContext({ growth: "sameVessel", multiplier: 2 }));
		assert.equal(line.amount, "1 1/2-2");
		assert.equal(line.unitAbbreviation, "tsp");
	});
});

describe("buildScalingModel", () => {
	it("returns nothing while scaling is off", () => {
		assert.equal(buildScalingModel(recipe({ enabled: false }), units, [lloyd]), undefined);
		assert.equal(buildScalingModel(recipe(undefined), units, [lloyd]), undefined);
	});

	it("builds batch sizes and other pans, scaling by area and pan count", () => {
		const model = buildScalingModel(
			recipe({
				enabled: true,
				growth: "addVessels",
				baseVessel: ref("lloyd") as never,
				multipliers: [1, 2, 3],
				vesselOptions: [{ _type: "vesselOption", _key: "d", vessel: ref("detroit") as never }],
			}),
			units,
			[lloyd, detroit],
		);
		assert.ok(model);
		assert.deepEqual(model.multipliers, [1, 2, 3]);
		assert.deepEqual(
			model.pans.map((pan) => pan.slug),
			[undefined, "detroit"],
		);
		// Three pans would be needed for 3x, and only two are owned.
		assert.equal(model.variants[variantKey(undefined, 3)], undefined);

		const base = model.variants[model.baseKey];
		assert.equal(base?.isBase, true);
		assert.deepEqual(base?.notes, []);

		const double = model.variants[variantKey(undefined, 2)];
		assert.equal(double?.lines.flour?.amount, "690");
		assert.equal(double?.lines.oil?.amount, "2");
		assert.equal(double?.serves, "8");
		assert.ok(double?.notes.includes(sizeNote));

		// 140 square inches against 113.1: about 1.24x.
		const detroitOne = model.variants[variantKey("detroit", 1)];
		assert.equal(detroitOne?.lines.flour?.amount, "427");
		assert.equal(detroitOne?.factors.flour?.toFixed(3), (140 / (Math.PI * 36)).toFixed(3));
	});

	it("caps a same-vessel recipe at the pot's fill limit", () => {
		const model = buildScalingModel(
			recipe({
				enabled: true,
				growth: "sameVessel",
				baseVessel: ref("misen") as never,
				batchVolume: 2,
				multipliers: [0.5, 1, 2, 3],
			}),
			units,
			[misen],
		);
		assert.ok(model);
		// 6 qt at 75% holds 4.5 qt: 2x (4 qt) fits and 3x (6 qt) doesn't.
		assert.ok(model.variants[variantKey(undefined, 2)]);
		assert.equal(model.variants[variantKey(undefined, 3)], undefined);
		assert.deepEqual(model.pans.length, 1);
	});
});

describe("multiplierLabel", () => {
	it("writes fractions", () => {
		assert.equal(multiplierLabel(0.5), "1/2x");
		assert.equal(multiplierLabel(1.5), "1 1/2x");
		assert.equal(multiplierLabel(2), "2x");
	});
});
