import tagHref from "@helpers/tag-href";
import getAboutPage from "@queries/live/getAboutPage";
import getSitemapRecipes from "@queries/live/getSitemapRecipes";
import getSiteInfo from "@shared/lib/site-info";
import type { MetadataRoute } from "next";
import "server-only";

/**
 * /sitemap.xml: the home page, the recipe and tag indexes, the About page once it is published and not
 * hidden from search engines, every recipe that isn't hidden, and every tag page with at least one recipe
 * that isn't hidden. lastModified is the newest update among the listed recipes a page shows (the About
 * page's own last update for /about).
 * Regenerated when a recipe or the About page is published (the queries are tagged "recipe" and "aboutPage").
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const [recipes, about, { baseUrl }] = await Promise.all([getSitemapRecipes(), getAboutPage(), getSiteInfo()]);
	const absolute = (path: string) => new URL(path, baseUrl).toString();
	const newest = (dates: ReadonlyArray<string>) =>
		dates.reduce<string | undefined>((a, b) => (!a || b > a ? b : a), undefined);

	const listed = recipes.filter((recipe) => !recipe.hidden);
	const latest = newest(listed.map((recipe) => recipe.updatedAt));

	// A tag whose recipes are all hidden is hidden too (its page says noindex), so only listed recipes count.
	const tagDates = new Map<string, string[]>();
	for (const recipe of listed) {
		for (const tag of new Set(recipe.tags)) {
			tagDates.set(tag, [...(tagDates.get(tag) ?? []), recipe.updatedAt]);
		}
	}

	const withDate = (url: string, date: string | undefined): MetadataRoute.Sitemap[number] =>
		date ? { url, lastModified: date } : { url };

	return [
		withDate(absolute("/"), latest),
		withDate(absolute("/recipe"), latest),
		withDate(absolute("/tags"), latest),
		...(about && about.disallowRobots !== true ? [withDate(absolute("/about"), about._updatedAt)] : []),
		...listed.map((recipe) => withDate(absolute(`/recipe/${encodeURIComponent(recipe.slug)}`), recipe.updatedAt)),
		...[...tagDates.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([tag, dates]) => withDate(absolute(tagHref(tag)), newest(dates))),
	];
}
