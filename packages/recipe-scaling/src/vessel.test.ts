import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	bottomAreaFactor,
	maxBatchMultiplier,
	sizeFactor,
	topArea,
	toVesselDimensions,
	type VesselDimensions,
	volumeQuarts,
} from "./vessel";

const round12: VesselDimensions = { shape: "round", diameter: 12, depth: 2.5 };
const round10: VesselDimensions = { shape: "round", diameter: 10, depth: 2 };
const detroit: VesselDimensions = { shape: "rectangle", length: 14, width: 10, depth: 2.5 };

function near(actual: number | undefined, expected: number, places = 2): void {
	assert.ok(actual !== undefined, "expected a number");
	assert.equal(Number(actual.toFixed(places)), Number(expected.toFixed(places)));
}

describe("topArea", () => {
	it("measures round and rectangular pans", () => {
		near(topArea(round12), 113.1, 1);
		near(topArea(detroit), 140, 1);
	});
});

describe("sizeFactor", () => {
	it("compares pans by area", () => {
		near(sizeFactor(round10, round12, "area"), 1.44);
		near(sizeFactor(round12, detroit, "area"), 1.24);
	});

	it("compares pans by volume, and needs a depth for it", () => {
		near(sizeFactor(round10, round12, "volume"), 1.8);
		assert.equal(sizeFactor({ shape: "round", diameter: 10 }, round12, "volume"), undefined);
	});
});

describe("volumeQuarts", () => {
	it("handles straight and sloped sides", () => {
		near(volumeQuarts({ shape: "rectangle", length: 13, width: 9, depth: 2 }), 4.05);
		const sloped: VesselDimensions = { shape: "round", diameter: 10, bottomDiameter: 8, depth: 2 };
		// Frustum: pi * h / 3 * (R^2 + Rr + r^2) = pi * 2 / 3 * (25 + 20 + 16) cubic inches.
		near(volumeQuarts(sloped), (((Math.PI * 2) / 3) * 61) / 57.75);
	});
});

describe("bottomAreaFactor", () => {
	it("uses the bottom size when a pan has sloped sides", () => {
		const skillet: VesselDimensions = { shape: "round", diameter: 12, bottomDiameter: 9 };
		near(bottomAreaFactor(round12, skillet), 81 / 144);
	});
});

describe("maxBatchMultiplier", () => {
	it("caps a batch by the pot's capacity and fill limit", () => {
		near(maxBatchMultiplier({ capacityQuarts: 6, maxFill: 0.75, batchVolumeQuarts: 4 }), 1.13);
		assert.equal(
			maxBatchMultiplier({ capacityQuarts: 6, maxFill: 0.75, batchVolumeQuarts: 0 }),
			Number.POSITIVE_INFINITY,
		);
	});
});

describe("toVesselDimensions", () => {
	it("reads round and rectangular pans and skips incomplete ones", () => {
		assert.deepEqual(toVesselDimensions({ shape: "round", diameter: 12, depth: 2.5, bottomDiameter: null }), {
			shape: "round",
			diameter: 12,
			bottomDiameter: undefined,
			depth: 2.5,
		});
		assert.equal(toVesselDimensions({ shape: "rectangle", length: 14 }), undefined);
		assert.equal(toVesselDimensions({ shape: "round" }), undefined);
		assert.equal(toVesselDimensions({ shape: "rectangle", length: 14, width: 10 })?.shape, "rectangle");
	});
});
