import assert from "node:assert/strict";
import { describe, it } from "node:test";
import allHiddenFromSearch from "./hidden-from-search";

describe("allHiddenFromSearch", () => {
	it("is true when every recipe is hidden", () => {
		assert.equal(allHiddenFromSearch([{ disallowRobots: true }, { disallowRobots: true }]), true);
	});

	it("is false when any recipe is shown", () => {
		assert.equal(allHiddenFromSearch([{ disallowRobots: true }, { disallowRobots: false }]), false);
	});

	it("treats a missing or null flag as shown", () => {
		assert.equal(allHiddenFromSearch([{ disallowRobots: true }, {}]), false);
		assert.equal(allHiddenFromSearch([{ disallowRobots: null }]), false);
	});

	it("is false for no recipes", () => {
		assert.equal(allHiddenFromSearch([]), false);
	});
});
