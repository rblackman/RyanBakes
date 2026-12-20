import type { Vessel } from "@ryan-bakes/sanity-types";
import { sanityFetch } from "@shared/lib/live";
import { groq } from "@shared/lib/sanity";
import "server-only";

const allVesselsQuery = groq`*[_type == "vessel"] | order(name asc){...}`;

/** Every pan and pot, for working out a scaled recipe's other pans and batch limits. */
export default async function getAllVessels(): Promise<Vessel[]> {
	const { data } = await sanityFetch({
		query: allVesselsQuery,
		tags: ["vessel"],
	});

	return data as Vessel[];
}
