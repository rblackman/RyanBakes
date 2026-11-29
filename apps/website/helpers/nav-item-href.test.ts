import assert from "node:assert/strict";
import { describe, it } from "node:test";
import navItemHref from "./nav-item-href";

describe("navItemHref", () => {
	it("links general pages by slug, and to the home page without one", () => {
		assert.equal(navItemHref({ type: "page", slug: { current: "about" } }), "/about");
		assert.equal(navItemHref({ type: "page", slug: null }), "/");
	});

	it("links the singletons to their fixed routes", () => {
		assert.equal(navItemHref({ type: "recipesPage", slug: null }), "/recipe");
		assert.equal(navItemHref({ type: "tagsPage", slug: null }), "/tags");
		assert.equal(navItemHref({ type: "aboutPage", slug: null }), "/about");
	});
});
