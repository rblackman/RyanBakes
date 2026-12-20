import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAmount } from "./amount";
import { buildScaleContext, scaleAmount, scaleServings, unscaledContext } from "./scale";

const twoPans = buildScaleContext({ growth: "addVessels", multiplier: 2 });
const doublePot = buildScaleContext({ growth: "sameVessel", multiplier: 2 });

describe("buildScaleContext", () => {
	it("adds pans for addVessels and keeps one pot for sameVessel", () => {
		assert.equal(twoPans.vesselCount, 2);
		assert.equal(doublePot.vesselCount, 1);
		assert.equal(buildScaleContext({ growth: "addVessels", multiplier: 0.5 }).vesselCount, 1);
	});
});

describe("scaleAmount", () => {
	it("scales linear amounts and both ends of a range", () => {
		assert.deepEqual(scaleAmount(parseAmount("345"), "linear", twoPans), { kind: "quantity", value: 690 });
		assert.deepEqual(scaleAmount(parseAmount("28-56"), "linear", twoPans), { kind: "range", low: 56, high: 112 });
	});

	it("applies the pan size factor to linear amounts", () => {
		const biggerPan = buildScaleContext({ growth: "addVessels", multiplier: 1, sizeFactor: 1.44 });
		const scaled = scaleAmount(parseAmount("240"), "linear", biggerPan);
		assert.equal(scaled.kind, "quantity");
		assert.equal(scaled.kind === "quantity" ? Number(scaled.value.toFixed(6)) : undefined, 345.6);
	});

	it("scales per-pan amounts by pan count, not by a bigger batch in one pot", () => {
		assert.deepEqual(scaleAmount(parseAmount("26"), "perVessel", twoPans), { kind: "quantity", value: 52 });
		assert.deepEqual(scaleAmount(parseAmount("1"), "perVessel", doublePot), { kind: "quantity", value: 1 });
	});

	it("keeps fixed amounts and words, and hides to-taste amounts", () => {
		assert.deepEqual(scaleAmount(parseAmount("1"), "fixed", twoPans), { kind: "quantity", value: 1 });
		assert.deepEqual(scaleAmount(parseAmount("Pinch"), "linear", twoPans), { kind: "text", text: "Pinch" });
		assert.deepEqual(scaleAmount(parseAmount("0"), "toTaste", twoPans), { kind: "none" });
	});

	it("turns start-low amounts into a range when scaling up, and scales them down linearly", () => {
		assert.deepEqual(scaleAmount(parseAmount("1/4"), "startLow", twoPans), { kind: "range", low: 0.375, high: 0.5 });
		const half = buildScaleContext({ growth: "sameVessel", multiplier: 0.5 });
		assert.deepEqual(scaleAmount(parseAmount("1/4"), "startLow", half), { kind: "quantity", value: 0.125 });
	});

	it("leaves everything alone at 1x", () => {
		assert.deepEqual(scaleAmount(parseAmount("1 1/2"), "linear", unscaledContext), { kind: "quantity", value: 1.5 });
	});
});

describe("scaleServings", () => {
	it("scales counts and ranges to whole servings", () => {
		assert.equal(scaleServings("4-6", 2), "8-12");
		assert.equal(scaleServings("8", 0.5), "4");
		assert.equal(scaleServings("2", 1.44), "3");
		assert.equal(scaleServings("a crowd", 2), "a crowd");
	});
});
