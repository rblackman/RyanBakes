/**
 * Pan and pot geometry, in inches and US quarts. Sizes are measured across the top, as makers list
 * them; the optional bottom size covers sloped sides.
 */
export type VesselDimensions =
	| Readonly<{
			shape: "round";
			diameter: number;
			bottomDiameter?: number | undefined;
			depth?: number | undefined;
	  }>
	| Readonly<{
			shape: "rectangle";
			length: number;
			width: number;
			bottomLength?: number | undefined;
			bottomWidth?: number | undefined;
			depth?: number | undefined;
	  }>;

/** How another pan is compared with the base pan: by area for flat bakes, by volume for deep fills. */
export type SizeBasis = "area" | "volume";

const cubicInchesPerQuart = 57.75;

function circleArea(diameter: number): number {
	return Math.PI * (diameter / 2) ** 2;
}

/** Area across the top, in square inches. */
export function topArea(vessel: VesselDimensions): number {
	return vessel.shape === "round" ? circleArea(vessel.diameter) : vessel.length * vessel.width;
}

/** Area of the bottom, in square inches. Falls back to the top when no bottom size is set. */
export function bottomArea(vessel: VesselDimensions): number {
	if (vessel.shape === "round") {
		return circleArea(vessel.bottomDiameter ?? vessel.diameter);
	}
	return (vessel.bottomLength ?? vessel.length) * (vessel.bottomWidth ?? vessel.width);
}

function middleArea(vessel: VesselDimensions): number {
	if (vessel.shape === "round") {
		return circleArea((vessel.diameter + (vessel.bottomDiameter ?? vessel.diameter)) / 2);
	}
	const length = (vessel.length + (vessel.bottomLength ?? vessel.length)) / 2;
	const width = (vessel.width + (vessel.bottomWidth ?? vessel.width)) / 2;
	return length * width;
}

/**
 * Volume in US quarts, or undefined without a depth. Uses the prismoid formula, which is exact for
 * straight and evenly sloped sides.
 */
export function volumeQuarts(vessel: VesselDimensions): number | undefined {
	if (vessel.depth === undefined || vessel.depth <= 0) {
		return undefined;
	}

	const cubicInches = (vessel.depth / 6) * (topArea(vessel) + 4 * middleArea(vessel) + bottomArea(vessel));
	return cubicInches / cubicInchesPerQuart;
}

/**
 * How much a recipe grows going from the base pan to the target pan: the ratio of top areas, or of
 * volumes. Undefined when the volume basis is asked for and either pan has no depth.
 */
export function sizeFactor(base: VesselDimensions, target: VesselDimensions, basis: SizeBasis): number | undefined {
	if (basis === "area") {
		return topArea(target) / topArea(base);
	}

	const baseVolume = volumeQuarts(base);
	const targetVolume = volumeQuarts(target);
	if (baseVolume === undefined || targetVolume === undefined) {
		return undefined;
	}
	return targetVolume / baseVolume;
}

/** Ratio of bottom areas, which is what per-pan ingredients such as pan oil follow. */
export function bottomAreaFactor(base: VesselDimensions, target: VesselDimensions): number {
	return bottomArea(target) / bottomArea(base);
}

export type CapacityLimit = Readonly<{
	/** The pot's capacity in quarts, as the maker lists it. */
	capacityQuarts: number;
	/** The share of the capacity a batch may fill, 0 to 1. A rule of thumb, not a measured limit. */
	maxFill: number;
	/** How many quarts the recipe takes up at 1x. */
	batchVolumeQuarts: number;
}>;

/** The largest multiplier that still fits the pot, or Infinity when the batch volume is not set. */
export function maxBatchMultiplier({ capacityQuarts, maxFill, batchVolumeQuarts }: CapacityLimit): number {
	if (batchVolumeQuarts <= 0) {
		return Number.POSITIVE_INFINITY;
	}
	return (capacityQuarts * maxFill) / batchVolumeQuarts;
}
