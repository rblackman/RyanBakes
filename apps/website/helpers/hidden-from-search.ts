type MaybeHidden = Readonly<{ disallowRobots?: boolean | null | undefined }>;

/**
 * True when a list page should be hidden from search engines because every recipe on it is: a tag
 * page whose recipes all have "Hide from search engines" on. An empty list is not hidden, since the
 * page 404s instead.
 */
export default function allHiddenFromSearch(recipes: ReadonlyArray<MaybeHidden>): boolean {
	return recipes.length > 0 && recipes.every((recipe) => recipe.disallowRobots === true);
}
