import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stegaEncodeSourceMap } from "@sanity/client/stega";
import tagHref from "./tag-href";

/** A tag as draft mode returns it: stega-encoded for visual editing. */
function stegaEncodedTag(tag: string): string {
	const encoded: unknown = stegaEncodeSourceMap(
		{ tags: [tag] },
		{
			documents: [{ _id: "drafts.recipe-1", _type: "recipe" }],
			paths: ["$['tags'][0]"],
			mappings: {
				"$['tags'][0]": { type: "value", source: { type: "documentValue", document: 0, path: 0 } },
			},
		},
		{ enabled: true, studioUrl: "https://studio.example.com" },
	);

	if (
		typeof encoded !== "object" ||
		encoded === null ||
		!("tags" in encoded) ||
		!Array.isArray(encoded.tags) ||
		typeof encoded.tags[0] !== "string"
	) {
		throw new Error("Could not stega-encode the test tag.");
	}

	return encoded.tags[0];
}

describe("tagHref", () => {
	it("links to the tag page", () => {
		assert.equal(tagHref("weeknight"), "/tags/weeknight");
	});

	it("encodes characters that are not safe in a path", () => {
		assert.equal(tagHref("bread & butter"), "/tags/bread%20%26%20butter");
	});

	it("drops stega characters from draft mode", () => {
		const encoded = stegaEncodedTag("gluten-free");
		assert.notEqual(encoded, "gluten-free");
		assert.equal(tagHref(encoded), "/tags/gluten-free");
	});
});
