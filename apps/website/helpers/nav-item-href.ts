import type { NavItemQueryResult } from "@queries/live/getNavItems";
import assertUnreachable from "./assert-unreachable";

/**
 * The path a navigation item links to: a general page at /<slug> (the home page when it has no slug),
 * and the singletons at their fixed routes.
 */
export default function navItemHref({ type, slug }: NavItemQueryResult["pageInfo"]): string {
	switch (type) {
		case "page": {
			const currentSlug = slug?.current;
			return currentSlug ? `/${currentSlug}` : "/";
		}
		case "recipesPage": {
			return "/recipe";
		}
		case "tagsPage": {
			return "/tags";
		}
		case "aboutPage": {
			return "/about";
		}
		default: {
			return assertUnreachable(type);
		}
	}
}
