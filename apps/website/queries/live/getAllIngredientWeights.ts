import type { IngredientWeight } from "@ryan-bakes/sanity-types";
import { sanityFetch } from "@shared/lib/live";
import { groq } from "@shared/lib/sanity";
import "server-only";

const allIngredientWeightsQuery = groq`*[_type == "ingredientWeight"]{_id, name, gramsPerCup, gramsEach, gramsMin, gramsMax}`;

type WeightFields = Pick<IngredientWeight, "_id" | "name" | "gramsPerCup" | "gramsEach" | "gramsMin" | "gramsMax">;

/** The shared ingredient weights, for switching recipe amounts between cups and grams. */
export default async function getAllIngredientWeights(): Promise<WeightFields[]> {
	const { data } = await sanityFetch({
		query: allIngredientWeightsQuery,
		tags: ["ingredientWeight"],
	});

	return data as WeightFields[];
}
