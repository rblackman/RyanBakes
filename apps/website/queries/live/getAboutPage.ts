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

// Internal links in the body get an "href" for the document they point to, so the renderer can link them.
const aboutPageQuery = groq`*[_type == "aboutPage" && _id == $aboutPageId][0]{
	...,
	body[]{
		...,
		_type == "block" => {
			markDefs[]{
				...,
				_type == "internalLink" => {
					"href": select(
						reference->_type == "recipe" => "/recipe/" + reference->slug.current,
						reference->_type == "recipesPage" => "/recipe",
						reference->_type == "tagsPage" => "/tags",
						reference->_type == "page" => "/" + reference->slug.current
					)
				}
			}
		}
	}
}`;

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
