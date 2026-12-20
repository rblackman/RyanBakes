import BakersPercentage from "@components/features/bakers-percentage";
import ScaleProvider from "@components/features/scaling/scale-context";
import ScalePicker from "@components/features/scaling/scale-picker";
import UnitProvider from "@components/features/scaling/unit-context";
import UnitToggle from "@components/features/scaling/unit-toggle";
import BakeModeToggle from "@components/ui/bake-mode-toggle";
import JsonLd from "@components/ui/json-ld";
import Tags from "@components/ui/tags";
import buildPageMetadata, { type SocialImage } from "@helpers/page-metadata";
import resolveParams from "@helpers/resolve-params";
import { shareCardPath, shareCardSize } from "@helpers/share-card";
import buildBreadcrumbJsonLd from "@helpers/structured-data/breadcrumbs";
import buildRecipeJsonLd from "@helpers/structured-data/recipe";
import type { JsonLd as JsonLdData } from "@helpers/structured-data/types";
import getAllIngredientWeights from "@queries/live/getAllIngredientWeights";
import getAllUnits from "@queries/live/getAllUnits";
import getAllVessels from "@queries/live/getAllVessels";
import getRecipeBySlug from "@queries/live/getRecipeBySlug";
import getAllRecipeSlugs from "@queries/static/getAllRecipeSlugs";
import { buildScalingModel, unitConversions } from "@ryan-bakes/recipe-scaling";
import type { Ingredient, Step } from "@ryan-bakes/sanity-types";
import { socialImageUrl } from "@shared/lib/image";
import getSiteInfo from "@shared/lib/site-info";
import type Keyed from "@t/keyed";
import type { Metadata } from "next";
import { stegaClean } from "next-sanity";
import "server-only";
import RecipeCommentary from "./features/commentary";
import RecipeCredit from "./features/credit";
import RecipeHero from "./features/hero";
import RecipeIngredients from "./features/ingredients";
import RecipeSteps from "./features/steps";

type RouteParams = Readonly<{ slug: string }>;

export type Props = Readonly<{
	params: RouteParams | Promise<RouteParams>;
}>;

export async function generateMetadata({ params }: Readonly<Props>): Promise<Metadata> {
	const { slug } = await resolveParams(params);
	const [recipe, site] = await Promise.all([getRecipeBySlug(slug), getSiteInfo()]);

	const title = stegaClean(recipe.title)?.trim() || "Recipe";
	const description = stegaClean(recipe.description)?.trim();
	// The sharing description and image are optional and fall back to the main description and picture,
	// and with neither image to the generated title card.
	const sharingDescription = stegaClean(recipe.ogDescription)?.trim();
	const sharingImage = recipe.openGraphImage?.asset ? recipe.openGraphImage : recipe.picture;
	const tags = stegaClean(recipe.tags ?? []);

	let ogImage: SocialImage | undefined;
	let twitterImage: SocialImage | undefined;

	if (sharingImage?.asset) {
		const alt = sharingImage.emptyAlt ? undefined : stegaClean(sharingImage.alt)?.trim() || undefined;
		ogImage = { url: socialImageUrl(sharingImage, 1200, 630), width: 1200, height: 630, alt };
		twitterImage = { url: socialImageUrl(sharingImage, 1200, 600), width: 1200, height: 600, alt };
	} else {
		// No photo yet: share the generated title card. The Twitter card falls back to the same image.
		const url = new URL(shareCardPath(slug, title), site.baseUrl).toString();
		ogImage = { url, ...shareCardSize, alt: title };
	}

	return buildPageMetadata({
		site,
		title,
		description,
		socialDescription: sharingDescription,
		path: `/recipe/${slug}`,
		type: "article",
		ogImage,
		twitterImage,
		noIndex: recipe.disallowRobots === true,
		keywords: tags,
		article: { publishedTime: recipe._createdAt, modifiedTime: recipe._updatedAt, tags },
	});
}

export default async function Page({ params }: Readonly<Props>) {
	const { slug } = await resolveParams(params);

	const [recipe, units, vessels, weights, site] = await Promise.all([
		getRecipeBySlug(slug),
		getAllUnits(),
		getAllVessels(),
		getAllIngredientWeights(),
		getSiteInfo(),
	]);
	const tags = recipe.tags ?? [];
	const showBakerPercentage = recipe.showBakerPercentage ?? false;
	const ingredients: Array<Keyed<Ingredient>> = recipe.ingredients ?? [];
	const steps: Array<Keyed<Step>> = recipe.steps ?? [];
	const commentary = recipe.commentary ?? [];

	const url = new URL(`/recipe/${slug}`, site.baseUrl).toString();
	// Structured data compares field values (units set to Fraction), so it gets stega-free copies.
	const recipeJsonLd = buildRecipeJsonLd({
		recipe: stegaClean(recipe),
		units: stegaClean(units),
		url,
		author: { "@type": "Person", name: site.authorName, url: site.baseUrl },
		imageUrl: socialImageUrl,
	});
	const breadcrumbs = buildBreadcrumbJsonLd([
		{ name: "Home", url: site.baseUrl },
		{ name: "Recipes", url: new URL("/recipe", site.baseUrl).toString() },
		{ name: stegaClean(recipe.title) ?? "", url },
	]);
	// Every batch and pan choice, worked out here so the page can switch between them in the browser.
	// Structured data above stays at the recipe as written.
	const scalingModel = buildScalingModel(
		stegaClean(recipe),
		stegaClean(units),
		stegaClean(vessels),
		stegaClean(weights),
	);
	// Each amount in grams and in cups, for the measuring switch. Works on every recipe, scaled or not.
	const conversions = unitConversions(stegaClean(recipe), stegaClean(units), stegaClean(weights));
	const structuredData = [recipeJsonLd, breadcrumbs].flatMap((item): JsonLdData[] => (item ? [item] : []));

	return (
		<>
			{structuredData.length > 0 && <JsonLd data={structuredData} />}
			<ScaleProvider model={scalingModel}>
				<UnitProvider conversions={conversions}>
					<RecipeHero recipe={recipe} />
					<div className="content">
						<Tags tags={tags} />
						<RecipeCredit source={recipe.source} />
						<RecipeCommentary commentary={commentary} />
						<BakeModeToggle />
						<ScalePicker />
						<UnitToggle />
						<RecipeIngredients ingredients={ingredients} units={units} />
						{showBakerPercentage && <BakersPercentage ingredients={ingredients} />}
						<RecipeSteps ingredients={ingredients} steps={steps} units={units} />
					</div>
				</UnitProvider>
			</ScaleProvider>
		</>
	);
}

export async function generateStaticParams(): Promise<RouteParams[]> {
	const slugs = await getAllRecipeSlugs();
	return slugs.map((slug) => ({ slug }));
}
