import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	decimalToFraction,
	formatAsFraction,
	normalizeAmountToFractions,
	splitAmountParts,
	toDecimalText,
} from "./fraction";

describe("decimalToFraction", () => {
	it("turns kitchen decimals into fractions", () => {
		assert.equal(decimalToFraction("0.25"), "1/4");
		assert.equal(decimalToFraction("1.5"), "1 1/2");
		assert.equal(decimalToFraction("0.33"), "1/3");
	});

	it("leaves amounts with no close fraction, and tiny amounts, as written", () => {
		assert.equal(decimalToFraction("0.3"), "0.3");
		assert.equal(decimalToFraction("0.005"), "0.005");
	});
});

describe("normalizeAmountToFractions and splitAmountParts", () => {
	it("rewrites every decimal in an amount and splits fractions into their own parts", () => {
		assert.equal(normalizeAmountToFractions("0.5-0.75"), "1/2-3/4");
		assert.deepEqual(
			splitAmountParts("1 1/2").map(({ text }) => text),
			["1", "1/2"],
		);
		assert.deepEqual(
			splitAmountParts("0.5-0.75").map(({ text }) => text),
			["1/2", "-", "3/4"],
		);
	});
});

describe("toDecimalText and formatAsFraction", () => {
	it("drops trailing zeros and floating point noise", () => {
		assert.equal(toDecimalText(2), "2");
		assert.equal(toDecimalText(4.300000000000001), "4.3");
		assert.equal(toDecimalText(0.375), "0.375");
	});

	it("writes scaled numbers as fractions where one fits", () => {
		assert.equal(formatAsFraction(2.125), "2 1/8");
		assert.equal(formatAsFraction(0.375), "3/8");
		assert.equal(formatAsFraction(1 / 3), "1/3");
	});
});
