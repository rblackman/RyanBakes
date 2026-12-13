import { readFile } from "node:fs/promises";
import { join } from "node:path";
import resolveParams from "@helpers/resolve-params";
import { shareCardSize } from "@helpers/share-card";
import getRecipeBySlug from "@queries/live/getRecipeBySlug";
import getAllRecipeSlugs from "@queries/static/getAllRecipeSlugs";
import getSiteInfo from "@shared/lib/site-info";
import { ImageResponse } from "next/og";
import { stegaClean } from "next-sanity";
import "server-only";
import TitleCard, { titleCardFonts } from "./title-card";

// The fonts don't depend on the request, so they are read once per server instance. Static latin
// subsets (woff) of the site's fonts, from Fontsource; licences sit beside them in assets/fonts.
const [headingFont, sansFont] = await Promise.all([
	readFile(join(process.cwd(), "assets/fonts/eb-garamond-latin-500-normal.woff")),
	readFile(join(process.cwd(), "assets/fonts/source-sans-3-latin-600-normal.woff")),
]);

type RouteParams = Readonly<{ slug: string }>;

type Context = Readonly<{
	params: RouteParams | Promise<RouteParams>;
}>;

/**
 * /recipe/[slug]/share-image: a 1200x630 PNG of the recipe's title in the site's style. The recipe
 * page points its Open Graph and Twitter images here only when the recipe has no sharing image and no
 * picture. Prebuilt for every recipe, and refreshed with the page, since it reads the recipe through
 * the same cache-tagged query. An unknown slug is a 404.
 */
export async function GET(_request: Request, { params }: Context) {
	const { slug } = await resolveParams(params);
	const [recipe, site] = await Promise.all([getRecipeBySlug(slug), getSiteInfo()]);

	const title = stegaClean(recipe.title)?.trim() || "Recipe";
	const host = new URL(site.baseUrl).host;

	return new ImageResponse(<TitleCard title={title} siteName={site.title} host={host} />, {
		...shareCardSize,
		fonts: [
			{ name: titleCardFonts.heading, data: headingFont, weight: 500, style: "normal" },
			{ name: titleCardFonts.sans, data: sansFont, weight: 600, style: "normal" },
		],
	});
}

export async function generateStaticParams(): Promise<RouteParams[]> {
	const slugs = await getAllRecipeSlugs();
	return slugs.map((slug) => ({ slug }));
}
