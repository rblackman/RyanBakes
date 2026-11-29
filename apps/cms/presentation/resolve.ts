import { defineDocuments, defineLocations, type PresentationPluginOptions } from "sanity/presentation";

/**
 * Tells the Presentation tool where documents show up on the website, so it can:
 * - open the page's own document next to the preview when you browse to it (`mainDocuments`), and
 * - list "Used on" pages at the top of a document in the Structure tool (`locations`).
 *
 * Routes must match `apps/website/app`. Units, navigation items and other shared documents appear
 * on many pages, so they get no locations; click them in the preview to edit them.
 */
export const resolve: NonNullable<PresentationPluginOptions["resolve"]> = {
	mainDocuments: defineDocuments([
		{
			route: "/recipe/:slug",
			filter: `_type == "recipe" && slug.current == $slug`,
		},
		{ route: "/recipe", type: "recipesPage" },
		{ route: "/tags", type: "tagsPage" },
		{ route: "/about", type: "aboutPage" },
		{
			// The home page shows the blocks of the page that Global Settings picks as its homepage.
			route: "/",
			filter: `_type == "page" && _id == *[_type == "siteConfig"][0].homepage._ref`,
		},
	]),
	locations: {
		recipe: defineLocations({
			select: { title: "title", slug: "slug.current" },
			resolve: (doc) => {
				const slug = typeof doc?.slug === "string" ? doc.slug : undefined;
				if (!slug) {
					return null;
				}

				const title = typeof doc?.title === "string" && doc.title.trim() ? doc.title : "Untitled recipe";
				// Only the recipe's own page. The Recipes page shows just the recipes it features, so listing
				// it here would be wrong for every other recipe.
				return {
					locations: [{ title, href: `/recipe/${encodeURIComponent(slug)}` }],
				};
			},
		}),
		recipesPage: defineLocations({
			locations: [{ title: "Recipes", href: "/recipe" }],
		}),
		tagsPage: defineLocations({
			locations: [{ title: "Tags", href: "/tags" }],
		}),
		aboutPage: defineLocations({
			locations: [{ title: "About", href: "/about" }],
		}),
		siteConfig: defineLocations({
			message: "Used on every page: the site title, tagline, menu and homepage",
			locations: [{ title: "Home", href: "/" }],
		}),
	},
};
