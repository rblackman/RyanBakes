import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildScaleContext, unscaledContext } from "../scale";
import { buildScalingModel, multiplierLabel, scaleLine, sizeNote, unitConversions, variantKey } from "./build";
import type { RecipeScalingSettings, ScalingIngredient, ScalingRecipe, ScalingUnit, ScalingVessel } from "./types";

function unit(id: string, fields: Omit<ScalingUnit, "_id">): ScalingUnit {
	return { _id: id, ...fields };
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

function vessel(id: string, fields: Omit<ScalingVessel, "_id">): ScalingVessel {
	return { _id: id, ...fields };
}

const lloyd = vessel("lloyd", {
	name: "Lloyd 12-inch",
	slug: { current: "lloyd-12" },
	shape: "round",
	diameter: 12,
	owned: 2,
});
const detroit = vessel("detroit", {
	name: "Lloyd 10 × 14 Detroit",
	slug: { current: "detroit" },
	shape: "rectangle",
	length: 14,
	width: 10,
	owned: 2,
});
const misen = vessel("misen", { name: "Misen Dutch oven", shape: "round", diameter: 10, capacity: 6, maxFill: 75 });

function ingredient(key: string, fields: Omit<ScalingIngredient, "_key">): ScalingIngredient {
	return { _key: key, ...fields };
}

function ref(id: string) {
	return { _ref: id };
}

const flour = ingredient("flour", { name: "Flour", amount: "345", unit: ref("gram") });
const oil = ingredient("oil", {
	name: "Olive oil",
	amount: "1",
	unit: ref("tbsp"),
	scaling: { behaviour: "perVessel" },
});
const salt = ingredient("salt", { name: "Salt", amount: "0", unit: ref("tsp"), scaling: { behaviour: "toTaste" } });

function recipe(scaling: RecipeScalingSettings | undefined, ingredients = [flour, oil, salt]): ScalingRecipe {
	return { serves: "4", ingredients, scaling };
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

	it("says about for a count's weight that comes from a range", () => {
		const eggs = ingredient("eggs", { amount: "1", unit: ref("large"), scaling: { weight: ref("w-egg") } });
		const weights = new Map([["w-egg", { _id: "w-egg", gramsEach: 50, gramsMin: 45, gramsMax: 55 }]]);
		const context = buildScaleContext({ growth: "addVessels", multiplier: 1, sizeFactor: 1.44 });
		const line = scaleLine(eggs, units, context, undefined, weights);
		assert.equal(line.grams, "about 72 g");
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

	it("keeps small amounts in units that don't round", () => {
		const loose = unit("loose", { name: "Drop", abbreviation: "drop", display: "Decimal", rounding: "none" });
		const line = scaleLine(
			ingredient("d", { amount: "0.01", unit: ref("loose") }),
			[...units, loose],
			buildScaleContext({ growth: "sameVessel", multiplier: 0.5 }),
		);
		assert.equal(line.amount, "0.005");
	});

	it("prints fixed amounts as written", () => {
		const bay = ingredient("b", { amount: "3", unit: ref("tsp"), scaling: { behaviour: "fixed" } });
		const line = scaleLine(bay, units, buildScaleContext({ growth: "sameVessel", multiplier: 2 }));
		assert.equal(line.amount, "3");
		assert.equal(line.unitAbbreviation, "tsp");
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
				baseVessel: ref("lloyd"),
				multipliers: [1, 2, 3],
				vesselOptions: [{ vessel: ref("detroit") }],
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
				baseVessel: ref("misen"),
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

describe("buildScalingModel with other pots", () => {
	const smallPot = vessel("small", {
		name: "Small pot",
		slug: { current: "small" },
		shape: "round",
		diameter: 8,
		capacity: 5,
		maxFill: 75,
	});
	const bigPot = vessel("big", {
		name: "Big pot",
		slug: { current: "big" },
		shape: "round",
		diameter: 10,
		capacity: 8,
		maxFill: 75,
	});

	it("always offers the recipe as written, even when it overfills the pot", () => {
		const model = buildScalingModel(
			recipe({
				enabled: true,
				growth: "sameVessel",
				baseVessel: ref("small"),
				batchVolume: 4,
				multipliers: [0.5, 1],
			}),
			units,
			[smallPot],
		);
		assert.ok(model?.variants[model.baseKey]);
		assert.ok(model?.variants[variantKey(undefined, 0.5)]);
	});

	it("offers another pot for a same-vessel recipe, checked against its own capacity", () => {
		const model = buildScalingModel(
			recipe({
				enabled: true,
				growth: "sameVessel",
				baseVessel: ref("small"),
				batchVolume: 2,
				multipliers: [1, 2],
				vesselOptions: [{ vessel: ref("big"), factor: 1.5 }],
			}),
			units,
			[smallPot, bigPot],
		);
		assert.ok(model);
		// The big pot holds 6 qt at 75%; 1x there is 3 qt and fits, 2x is 6 qt and fits exactly.
		assert.ok(model.variants[variantKey("big", 1)]);
		assert.ok(model.variants[variantKey("big", 2)]);
		assert.equal(model.variants[variantKey("big", 1)]?.lines.flour?.amount, "518");
		// The small pot holds 3.75 qt: 2x (4 qt) doesn't fit.
		assert.equal(model.variants[variantKey(undefined, 2)], undefined);
	});
});

describe("buildScalingModel without a pan", () => {
	it("offers every batch size when no pan is set", () => {
		const model = buildScalingModel(
			recipe({ enabled: true, growth: "addVessels", multipliers: [0.5, 1, 2, 3] }),
			units,
			[],
		);
		assert.ok(model);
		assert.equal(Object.keys(model.variants).length, 4);
		assert.equal(model.variants[variantKey(undefined, 3)]?.lines.flour?.amount, "1035");
		const notes = model.variants[variantKey(undefined, 3)]?.notes ?? [];
		assert.ok(notes.every((note) => !note.startsWith("Makes ")));
	});
});

describe("unit conversions", () => {
	const cup = unit("cup", {
		name: "Cup",
		abbreviation: "C",
		display: "Fraction",
		kind: "volume",
		rounding: "quarters",
		milliliters: 236.5882365,
	});
	const ounces = unit("oz", {
		name: "Ounces",
		abbreviation: "oz",
		display: "Decimal",
		kind: "weight",
		rounding: "tenths",
	});
	const all = [...units, cup, ounces];

	it("shows cups as grams with grams per cup, and grams as cups", () => {
		const sugar = ingredient("sugar", { amount: "1/2", unit: ref("cup"), scaling: { gramsPerCup: 200 } });
		const flourByWeight = ingredient("flour", { amount: "360", unit: ref("gram"), scaling: { gramsPerCup: 120 } });
		const conversions = unitConversions({ ingredients: [sugar, flourByWeight] }, all);
		assert.equal(conversions.sugar?.grams?.amount, "100");
		assert.equal(conversions.sugar?.grams?.unitAbbreviation, "g");
		assert.equal(conversions.sugar?.volume, undefined);
		assert.equal(conversions.flour?.grams, undefined);
		assert.equal(conversions.flour?.volume?.amount, "3");
		assert.equal(conversions.flour?.volume?.unitAbbreviation, "C");
	});

	it("converts ounces and counts by weight, and leaves out what it can't convert", () => {
		const cheese = ingredient("cheese", { amount: "8", unit: ref("oz") });
		const eggs = ingredient("eggs", { amount: "2", unit: ref("large"), scaling: { gramsEach: 50 } });
		const milk = ingredient("milk", { amount: "1", unit: ref("cup") });
		const conversions = unitConversions({ ingredients: [cheese, eggs, milk, salt] }, all);
		assert.equal(conversions.cheese?.grams?.amount, "227");
		assert.equal(conversions.eggs?.grams?.amount, "100");
		assert.equal(conversions.milk, undefined);
		assert.equal(conversions.salt, undefined);
	});

	it("converts the scaled amount, and a fixed amount as written", () => {
		const sugar = ingredient("sugar", { amount: "1/2", unit: ref("cup"), scaling: { gramsPerCup: 200 } });
		const bay = ingredient("bay", { amount: "1", unit: ref("cup"), scaling: { behaviour: "fixed", gramsPerCup: 10 } });
		const context = buildScaleContext({ growth: "sameVessel", multiplier: 2 });
		assert.equal(scaleLine(sugar, all, context).alternates?.grams?.amount, "200");
		assert.equal(scaleLine(bay, all, context).alternates?.grams?.amount, "10");
	});

	it("keeps both ends of a weight range on one spoon or cup", () => {
		const flourRange = ingredient("f", { amount: "15-60", unit: ref("gram"), scaling: { gramsPerCup: 120 } });
		const volume = unitConversions({ ingredients: [flourRange] }, all).f?.volume;
		assert.equal(volume?.amount, "2-8");
		assert.equal(volume?.unitAbbreviation, "Tbsp");
	});

	it("converts a range that starts at zero", () => {
		const sugar = ingredient("s", { amount: "0-1", unit: ref("cup"), scaling: { gramsPerCup: 200 } });
		assert.equal(unitConversions({ ingredients: [sugar] }, all).s?.grams?.amount, "0-200");
		const flourRange = ingredient("f", { amount: "0-360", unit: ref("gram"), scaling: { gramsPerCup: 120 } });
		assert.equal(unitConversions({ ingredients: [flourRange] }, all).f?.volume?.amount, "0-3");
	});

	it("uses a shared ingredient weight when the line sets none, with the line's own value first", () => {
		const weights = [
			{ _id: "w-sugar", name: "Sugar", gramsPerCup: 198 },
			{ _id: "w-berries", name: "Blueberries", gramsPerCup: 155, gramsMin: 140, gramsMax: 170 },
			{ _id: "w-egg", name: "Egg", gramsEach: 50 },
		];
		const sugar = ingredient("s", { amount: "1", unit: ref("cup"), scaling: { weight: ref("w-sugar") } });
		const own = ingredient("o", {
			amount: "1",
			unit: ref("cup"),
			scaling: { weight: ref("w-sugar"), gramsPerCup: 200 },
		});
		const berries = ingredient("b", { amount: "1", unit: ref("cup"), scaling: { weight: ref("w-berries") } });
		const eggs = ingredient("e", { amount: "2", unit: ref("large"), scaling: { weight: ref("w-egg") } });
		const missing = ingredient("m", { amount: "1", unit: ref("cup"), scaling: { weight: ref("w-gone") } });
		const conversions = unitConversions({ ingredients: [sugar, own, berries, eggs, missing] }, all, weights);
		assert.equal(conversions.s?.grams?.amount, "198");
		assert.equal(conversions.o?.grams?.amount, "200");
		assert.equal(conversions.b?.grams?.amount, "155");
		assert.equal(conversions.b?.grams?.approximate, true);
		assert.equal(conversions.s?.grams?.approximate, false);
		assert.equal(conversions.e?.grams?.amount, "100");
		assert.equal(conversions.m, undefined);
	});

	it("marks only the factor that came from a range as approximate", () => {
		const weights = [{ _id: "w-mixed", gramsEach: 32, gramsMin: 30, gramsMax: 35 }];
		const own = ingredient("o", {
			amount: "1",
			unit: ref("cup"),
			scaling: { weight: ref("w-mixed"), gramsPerCup: 200 },
		});
		const conversions = unitConversions({ ingredients: [own] }, all, weights);
		assert.equal(conversions.o?.grams?.amount, "200");
		assert.equal(conversions.o?.grams?.approximate, false);
	});

	it("converts both ends of a range", () => {
		const water = ingredient("water", { amount: "1-2", unit: ref("cup"), scaling: { gramsPerCup: 236 } });
		assert.equal(unitConversions({ ingredients: [water] }, all).water?.grams?.amount, "236-472");
	});
});

describe("multiplierLabel", () => {
	it("writes fractions", () => {
		assert.equal(multiplierLabel(0.5), "1/2x");
		assert.equal(multiplierLabel(1.5), "1 1/2x");
		assert.equal(multiplierLabel(2), "2x");
	});
});
