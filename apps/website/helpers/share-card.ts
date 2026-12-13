/**
 * The title card: a generated sharing image for recipes that have no photo yet (no sharing image and
 * no main picture). Served by app/recipe/[slug]/share-image/route.tsx.
 */

/** Open Graph's recommended size. Twitter's large card shows the same image. */
export const shareCardSize = { width: 1200, height: 630 } as const;

/**
 * Short, stable fingerprint of a string (32-bit FNV-1a in base 36). Not for security: it only changes
 * the card's URL when its text changes.
 */
function fingerprint(value: string): string {
	let hash = 0x811c9dc5;
	for (const char of value) {
		hash ^= char.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 0x01000193);
	}

	return (hash >>> 0).toString(36);
}

/**
 * Path of a recipe's title card, e.g. /recipe/one-pot-lasagna/share-image?v=1x2y3z. The `v` parameter
 * changes with the title, so sites that cache shared images by URL (Facebook, Slack, iMessage) fetch
 * the new card after a rename. The route ignores it.
 */
export function shareCardPath(slug: string, title: string): string {
	return `/recipe/${encodeURIComponent(slug)}/share-image?v=${fingerprint(title.trim())}`;
}

/**
 * Font size in pixels for the title, so a short title fills the card and a long one still fits in
 * three lines. Steps rather than a formula, so nearby lengths look the same.
 */
export function shareCardTitleSize(title: string): number {
	const length = title.trim().length;

	if (length <= 22) {
		return 104;
	}

	if (length <= 36) {
		return 88;
	}

	if (length <= 56) {
		return 74;
	}

	return 60;
}
