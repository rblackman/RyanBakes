import { formatAsFraction } from "@ryan-bakes/recipe-scaling";

/** The key a batch and pan choice is stored under. The recipe's own pan has no slug. */
export function variantKey(panSlug: string | undefined, multiplier: number): string {
	return `${panSlug ?? ""}|${multiplier}`;
}

/** "1/2x", "1x", "1 1/2x": a multiplier as a reader sees it. */
export function multiplierLabel(multiplier: number): string {
	return `${formatAsFraction(multiplier)}x`;
}
