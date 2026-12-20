import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { amountHelp, checkAmountText, parseAmount, parseQuantity } from "./amount";

describe("parseQuantity", () => {
	it("reads whole numbers, decimals, fractions and mixed numbers", () => {
		assert.equal(parseQuantity("2"), 2);
		assert.equal(parseQuantity("0.25"), 0.25);
		assert.equal(parseQuantity(".5"), 0.5);
		assert.equal(parseQuantity("1/2"), 0.5);
		assert.equal(parseQuantity("1 1/2"), 1.5);
	});

	it("rejects division by zero and anything that isn't a number", () => {
		assert.equal(parseQuantity("1/0"), undefined);
		assert.equal(parseQuantity("1 1/0"), undefined);
		assert.equal(parseQuantity("Pinch"), undefined);
		assert.equal(parseQuantity("350g"), undefined);
	});
});

describe("parseAmount", () => {
	it("reads quantities and ranges, with or without spaces around the dash", () => {
		assert.deepEqual(parseAmount("426"), { kind: "quantity", value: 426 });
		assert.deepEqual(parseAmount("1 1/2"), { kind: "quantity", value: 1.5 });
		assert.deepEqual(parseAmount("28-56"), { kind: "range", low: 28, high: 56 });
		assert.deepEqual(parseAmount("1 - 2"), { kind: "range", low: 1, high: 2 });
		assert.deepEqual(parseAmount("1/2-3/4"), { kind: "range", low: 0.5, high: 0.75 });
	});

	it("keeps words and unreadable amounts as text, and empty as empty", () => {
		assert.deepEqual(parseAmount("Pinch"), { kind: "text", text: "Pinch" });
		assert.deepEqual(parseAmount("1/0"), { kind: "text", text: "1/0" });
		assert.deepEqual(parseAmount("  "), { kind: "empty" });
		assert.deepEqual(parseAmount(undefined), { kind: "empty" });
	});
});

describe("checkAmountText", () => {
	it("accepts numbers, fractions, ranges, words and empty amounts", () => {
		for (const amount of ["2", "0.25", "1/2", "1 1/2", "2-3", "1 - 2", "Pinch", "", undefined]) {
			assert.equal(checkAmountText(amount), undefined, String(amount));
		}
	});

	it("explains the common mistakes the way Studio always has", () => {
		assert.equal(checkAmountText("1,5"), "Use a dot for decimals, e.g. 1.5.");
		assert.equal(checkAmountText("350g"), `Put the unit in the Unit field, not in the amount. ${amountHelp}`);
		assert.equal(checkAmountText("about 2?"), amountHelp);
		assert.equal(checkAmountText("1/0"), "1/0 divides by zero.");
		assert.equal(checkAmountText("1 3/0"), "3/0 divides by zero.");
		assert.equal(checkAmountText("1-2/0"), "2/0 divides by zero.");
	});
});

describe("amount checks on long input", () => {
	it("stay fast on long runs of digits", () => {
		const long = "0".repeat(50_000);
		const started = performance.now();
		checkAmountText(`${long}x`);
		checkAmountText(long);
		parseAmount(`${long}/`);
		assert.ok(performance.now() - started < 500);
	});
});
