import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shareCardPath, shareCardTitleSize } from "./share-card";

describe("shareCardPath", () => {
	it("builds the title card path under the recipe", () => {
		assert.match(
			shareCardPath("one-pot-lasagna", "One Pot Lasagna"),
			/^\/recipe\/one-pot-lasagna\/share-image\?v=[0-9a-z]+$/,
		);
	});

	it("encodes characters that aren't safe in a path segment", () => {
		assert.ok(
			shareCardPath("crème brûlée", "Crème Brûlée").startsWith("/recipe/cr%C3%A8me%20br%C3%BBl%C3%A9e/share-image?v="),
		);
	});

	it("changes the version only when the title changes", () => {
		const path = shareCardPath("one-pot-lasagna", "One Pot Lasagna");

		assert.equal(shareCardPath("one-pot-lasagna", " One Pot Lasagna "), path);
		assert.notEqual(shareCardPath("one-pot-lasagna", "One-Pot Lasagna"), path);
	});
});

describe("shareCardTitleSize", () => {
	it("gives short titles the largest size", () => {
		assert.equal(shareCardTitleSize("One Pot Lasagna"), 104);
	});

	it("steps down as titles get longer", () => {
		const sizes = [
			"Whipped Vanilla Honey Butter",
			"Detroit Style Pizza with a Crispy Cheese Crust",
			"Overnight Sourdough Cinnamon Rolls with Brown Butter and Cream Cheese Frosting",
		].map(shareCardTitleSize);

		assert.deepEqual(sizes, [88, 74, 60]);
	});

	it("ignores surrounding whitespace", () => {
		assert.equal(shareCardTitleSize("  One Pot Lasagna  "), shareCardTitleSize("One Pot Lasagna"));
	});
});
