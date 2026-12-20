import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toLadder, toMilliliters } from "./ladder";

function teaspoons(amount: number): number {
	return toMilliliters(amount, "teaspoon") ?? 0;
}

function tablespoons(amount: number): number {
	return toMilliliters(amount, "tablespoon") ?? 0;
}

describe("toLadder", () => {
	it("moves up the ladder when the larger unit reads cleanly", () => {
		assert.deepEqual(toLadder(teaspoons(6)), { id: "tablespoon", amount: 2 });
		assert.deepEqual(toLadder(tablespoons(4)), { id: "cup", amount: 0.25 });
		assert.deepEqual(toLadder(tablespoons(16)), { id: "cup", amount: 1 });
	});

	it("uses thirds of a cup when they fit better than quarters", () => {
		assert.deepEqual(toLadder(tablespoons(16 / 3)), { id: "cup", amount: 0.333333 });
	});

	it("stays in the smaller unit when no larger amount is within 5%", () => {
		assert.deepEqual(toLadder(tablespoons(5)), { id: "tablespoon", amount: 5 });
		assert.deepEqual(toLadder(teaspoons(0.75)), { id: "teaspoon", amount: 0.75 });
		assert.deepEqual(toLadder(teaspoons(1.5)), { id: "teaspoon", amount: 1.5 });
	});

	it("moves down the ladder for small amounts", () => {
		assert.deepEqual(toLadder(tablespoons(0.5)), { id: "teaspoon", amount: 1.5 });
	});

	it("returns undefined for nothing to measure", () => {
		assert.equal(toLadder(0), undefined);
		assert.equal(toLadder(Number.NaN), undefined);
	});
});

describe("toMilliliters", () => {
	it("knows the ladder units and nothing else", () => {
		assert.equal(Math.round(toMilliliters(1, "cup") ?? 0), 237);
		assert.equal(toMilliliters(1, "pinch"), undefined);
	});
});
