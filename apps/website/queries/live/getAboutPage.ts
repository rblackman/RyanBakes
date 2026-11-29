import type { AboutPageQueryResult } from "@ryan-bakes/sanity-types";
import { sanityFetch } from "@shared/lib/live";
import { groq } from "@shared/lib/sanity";
import "server-only";

/**
 * Fixed ID of the About page singleton (see `apps/cms/singletons.ts`). Unlike the older singletons it
 * has no environment variable: the ID is the same in every environment, so a variable would add a
 * required setting without making anything configurable.
 */
export const aboutPageId = "aboutPage";

const aboutPageQuery = groq`*[_type == "aboutPage" && _id == $aboutPageId][0]{...}`;

/**
 * The About page, or null until it is published. Callers hide the page, its links and its sitemap entry
 * while it is null rather than show placeholder copy.
 */
export default async function getAboutPage(): Promise<AboutPageQueryResult> {
	const { data } = await sanityFetch({
		query: aboutPageQuery,
		params: { aboutPageId },
		tags: ["aboutPage", `page:${aboutPageId}`],
	});

	return data as AboutPageQueryResult;
}
