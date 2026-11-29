import type { AboutPageQueryResult } from "@ryan-bakes/sanity-types";
import { serverEnv } from "@shared/config/env.server";
import { sanityFetch } from "@shared/lib/live";
import { groq } from "@shared/lib/sanity";
import "server-only";

/**
 * Fixed ID of the About page singleton (see `apps/cms/singletons.ts`). Unlike the older singletons it
 * has no environment variable: the ID is the same in every environment, so a variable would add a
 * required setting without making anything configurable.
 */
export const aboutPageId = "aboutPage";

const siteConfigKey = serverEnv.SITE_CONFIG_KEY;

// Internal links in the body get an "href" for the document they point to, so the renderer can link them.
// General pages have no route of their own: only the configured homepage (served at "/") gets an href, and
// links to other pages stay unresolved and render as plain text.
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
						reference._ref == *[_type == "siteConfig" && _id == $siteConfigKey][0].homepage._ref => "/"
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
		params: { aboutPageId, siteConfigKey },
		// Link targets live in other documents: refresh when a recipe slug or the configured homepage changes.
		tags: ["aboutPage", `page:${aboutPageId}`, "recipe", "siteConfig", `siteConfig:${siteConfigKey}`],
	});

	return data as AboutPageQueryResult;
}
