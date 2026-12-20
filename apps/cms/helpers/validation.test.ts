import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ValidationContext } from "sanity";
import {
	findQuantityInText,
	validateScalingSetup,
	vesselDimensions,
	warnOnScalingSentinel,
	warnOnStepQuantities,
} from "./validation";

type Vessel = Record<string, unknown> & { _id: string };

/** A validation context with just what these validators read: the document and a client that answers one query. */
function contextWith(document: unknown, vessels: Vessel[] = [], parent?: unknown): ValidationContext {
	const client = { fetch: async () => vessels };
	return { document, parent, getClient: () => client } as unknown as ValidationContext;
}

const scalingOn = { scaling: { enabled: true } };
const scalingOff = { scaling: { enabled: false } };

function textStep(text: string) {
	return {
		content: [{ _type: "textSection", text: [{ _type: "block", children: [{ text }] }] }],
	};
}

describe("findQuantityInText", () => {
	it("finds amounts written with a space or joined to the unit", () => {
		assert.equal(findQuantityInText("Add the 300 g of flour."), "300 g");
		assert.equal(findQuantityInText("Stir in 2 cups, then rest."), "2 cups");
		assert.equal(findQuantityInText("Use 1/2 tsp salt"), "1/2 tsp");
		assert.equal(findQuantityInText("Whisk in 15g butter"), "15g");
		assert.equal(findQuantityInText("Add flour (300 g)."), "300 g");
	});

	it("ignores numbers that aren't amounts", () => {
		assert.equal(findQuantityInText("Bake at 450 for 12 minutes in 2 pans."), undefined);
		assert.equal(findQuantityInText(""), undefined);
	});

	it("stays fast on long input", () => {
		const started = performance.now();
		findQuantityInText(`${"1".repeat(50_000)}${".".repeat(50_000)}x`);
		assert.ok(performance.now() - started < 500);
	});
});

describe("vesselDimensions", () => {
	it("reads round and rectangular pans and skips incomplete ones", () => {
		assert.deepEqual(vesselDimensions({ _id: "a", shape: "round", diameter: 12, depth: 2.5 }), {
			shape: "round",
			diameter: 12,
			bottomDiameter: undefined,
			depth: 2.5,
		});
		assert.equal(vesselDimensions({ _id: "b", shape: "rectangle", length: 14 })?.shape, undefined);
		assert.equal(vesselDimensions({ _id: "c", shape: "round" }), undefined);
	});
});

describe("warnOnScalingSentinel", () => {
	it("flags a 0 amount only when scaling is on", async () => {
		assert.match(String(await warnOnScalingSentinel("0", contextWith(scalingOn))), /To taste/);
		assert.equal(await warnOnScalingSentinel("0", contextWith(scalingOff)), true);
		assert.equal(await warnOnScalingSentinel("2", contextWith(scalingOn)), true);
	});

	it("clears once the ingredient is set to To taste", async () => {
		const parent = { scaling: { behaviour: "toTaste" } };
		assert.equal(await warnOnScalingSentinel("0", contextWith(scalingOn, [], parent)), true);
	});
});

describe("warnOnStepQuantities", () => {
	it("names the step that spells out an amount", async () => {
		const steps = [textStep("Mix everything."), textStep("Add the 300 g of flour.")];
		assert.match(String(await warnOnStepQuantities(steps, contextWith(scalingOn))), /^Step 2 mentions "300 g"/);
		assert.equal(await warnOnStepQuantities(steps, contextWith(scalingOff)), true);
	});
});

describe("validateScalingSetup", () => {
	const lloyd: Vessel = { _id: "lloyd", name: "Lloyd 12-inch", shape: "round", diameter: 12, owned: 1 };
	const misen: Vessel = {
		_id: "misen",
		name: "Misen Dutch oven",
		shape: "round",
		diameter: 10,
		capacity: 6,
		maxFill: 75,
	};

	it("asks for at least one batch size including 1x", async () => {
		assert.equal(
			await validateScalingSetup({ enabled: true, multipliers: [] }, contextWith({})),
			"Pick at least one batch size.",
		);
		assert.match(
			String(await validateScalingSetup({ enabled: true, multipliers: [2] }, contextWith({}))),
			/Include 1x/,
		);
	});

	it("warns when a batch needs more pans than you own", async () => {
		const scaling = { enabled: true, growth: "addVessels", baseVessel: { _ref: "lloyd" }, multipliers: [1, 2] };
		assert.equal(
			await validateScalingSetup(scaling, contextWith({}, [lloyd])),
			"2x needs 2 of Lloyd 12-inch, and you own 1.",
		);
	});

	it("allows a batch that only another pan you own enough of can make", async () => {
		const scaling = {
			enabled: true,
			growth: "addVessels",
			baseVessel: { _ref: "lloyd" },
			vesselOptions: [{ vessel: { _ref: "sheet" }, factor: 1 }],
			multipliers: [1, 4],
		};
		const lloydPair = { ...lloyd, owned: 2 };
		const sheets = { ...lloyd, _id: "sheet", name: "Eighth sheet", owned: 4 };
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [lloydPair, sheets])), true);
		const unsized = { ...sheets, diameter: undefined };
		const unsizedOption = { ...scaling, vesselOptions: [{ vessel: { _ref: "sheet" } }] };
		assert.equal(
			await validateScalingSetup(unsizedOption, contextWith({}, [lloydPair, unsized])),
			"4x needs 4 of Lloyd 12-inch, and you own 2.",
		);
		const fewSheets = { ...sheets, owned: 3 };
		assert.equal(
			await validateScalingSetup(scaling, contextWith({}, [lloydPair, fewSheets])),
			"4x needs 4 of one pan, and you own at most 3 of any pan here.",
		);
	});

	it("doesn't count pans for a recipe with no base pan", async () => {
		const scaling = {
			enabled: true,
			growth: "addVessels",
			vesselOptions: [{ vessel: { _ref: "lloyd" }, factor: 1 }],
			multipliers: [1, 4],
		};
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [lloyd])), true);
	});

	it("warns when a batch would overfill the pot", async () => {
		const scaling = {
			enabled: true,
			growth: "sameVessel",
			baseVessel: { _ref: "misen" },
			batchVolume: 4,
			multipliers: [0.5, 1, 2],
		};
		assert.match(
			String(await validateScalingSetup(scaling, contextWith({}, [misen]))),
			/^2x would fill Misen Dutch oven/,
		);
	});

	it("needs a depth on every pan to compare by volume", async () => {
		const scaling = {
			enabled: true,
			growth: "addVessels",
			baseVessel: { _ref: "lloyd" },
			vesselOptions: [{ vessel: { _ref: "misen" } }],
			multipliers: [1],
			sizeBasis: "volume",
		};
		assert.match(
			String(await validateScalingSetup(scaling, contextWith({}, [lloyd, misen]))),
			/needs a depth on Lloyd 12-inch/,
		);
	});

	it("asks for the pot when a same-vessel recipe has only other pans", async () => {
		const scaling = {
			enabled: true,
			growth: "sameVessel",
			vesselOptions: [{ vessel: { _ref: "misen" } }],
			multipliers: [1],
		};
		assert.match(String(await validateScalingSetup(scaling, contextWith({}, [misen]))), /^Pick the pot/);
	});

	it("goes by the draft pan whatever order the query returns", async () => {
		const scaling = { enabled: true, growth: "addVessels", baseVessel: { _ref: "lloyd" }, multipliers: [1, 2] };
		const published = { ...lloyd, owned: 2 };
		const draft = { ...lloyd, _id: "drafts.lloyd", owned: 1 };
		const expected = "2x needs 2 of Lloyd 12-inch, and you own 1.";
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [draft, published])), expected);
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [published, draft])), expected);
	});

	it("skips the depth check for pans with their own factor", async () => {
		const scaling = {
			enabled: true,
			growth: "addVessels",
			baseVessel: { _ref: "lloyd" },
			vesselOptions: [{ vessel: { _ref: "misen" }, factor: 1.5 }],
			multipliers: [1],
			sizeBasis: "volume",
		};
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [lloyd, misen])), true);
	});

	it("needs a batch volume and a pot size for a same-vessel recipe", async () => {
		const scaling = { enabled: true, growth: "sameVessel", baseVessel: { _ref: "misen" }, multipliers: [1, 2] };
		assert.match(String(await validateScalingSetup(scaling, contextWith({}, [misen]))), /^Fill in the batch volume/);
		const noSize = { _id: "misen", name: "Misen Dutch oven", shape: "round", diameter: 10 };
		assert.match(
			String(await validateScalingSetup({ ...scaling, batchVolume: 2 }, contextWith({}, [noSize]))),
			/^Give Misen Dutch oven a capacity/,
		);
	});

	it("asks for a base pan when other pans are sized against it", async () => {
		const scaling = {
			enabled: true,
			growth: "addVessels",
			vesselOptions: [{ vessel: { _ref: "lloyd" } }],
			multipliers: [1],
		};
		assert.match(String(await validateScalingSetup(scaling, contextWith({}, [lloyd]))), /^Pick the base pan/);
		const overridden = { ...scaling, vesselOptions: [{ vessel: { _ref: "lloyd" }, factor: 2 }] };
		assert.equal(await validateScalingSetup(overridden, contextWith({}, [lloyd])), true);
	});

	it("passes a sound setup and anything with scaling off", async () => {
		const scaling = { enabled: true, growth: "addVessels", baseVessel: { _ref: "lloyd" }, multipliers: [0.5, 1] };
		assert.equal(await validateScalingSetup(scaling, contextWith({}, [lloyd])), true);
		assert.equal(await validateScalingSetup({ enabled: false }, contextWith({})), true);
	});
});
