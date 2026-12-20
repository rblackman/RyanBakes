import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { roundAmount } from "./rounding";

describe("roundAmount", () => {
	it("rounds grams to 0.1 g under 10 g and whole grams above", () => {
		assert.deepEqual(roundAmount(4.32, "grams"), { value: 4.3, approximate: false });
		assert.deepEqual(roundAmount(690.4, "grams"), { value: 690, approximate: false });
		assert.deepEqual(roundAmount(9.96, "grams"), { value: 10, approximate: false });
	});

	it("rounds halfway amounts up despite floating point noise", () => {
		assert.equal(roundAmount(1.15, "grams").value, 1.2);
		assert.equal(roundAmount(9.95, "grams").value, 10);
		assert.equal(roundAmount(9.25, "tenths").value, 9.3);
		assert.equal(roundAmount(0.0625, "eighths").value, 0.125);
	});

	it("never rounds a positive amount to zero", () => {
		assert.equal(roundAmount(0.02, "grams").value, 0.1);
		assert.equal(roundAmount(0.03, "eighths").value, 0.125);
	});

	it("snaps spoons to eighths and cups to quarters", () => {
		assert.equal(roundAmount(2.16, "eighths").value, 2.125);
		assert.equal(roundAmount(0.72, "quarters").value, 0.75);
	});

	it("rounds counts to halves under 3 and wholes above, flagging a moved count as approximate", () => {
		assert.deepEqual(roundAmount(1.44, "count"), { value: 1.5, approximate: true });
		assert.deepEqual(roundAmount(2, "count"), { value: 2, approximate: false });
		assert.deepEqual(roundAmount(4.4, "count"), { value: 4, approximate: true });
	});

	it("keeps one decimal for ounces and leaves `none` alone", () => {
		assert.equal(roundAmount(9.24, "tenths").value, 9.2);
		assert.equal(roundAmount(1.2345, "none").value, 1.2345);
	});

	it("treats zero, negative and non-finite input as zero", () => {
		assert.equal(roundAmount(0, "grams").value, 0);
		assert.equal(roundAmount(-3, "grams").value, 0);
		assert.equal(roundAmount(Number.NaN, "grams").value, 0);
	});
});
