import Heading from "@components/ui/heading";
import throwError from "@helpers/throw-error";
import type { Ingredient } from "@ryan-bakes/sanity-types";
import type Keyed from "@t/keyed";
import { stegaClean } from "next-sanity";
import BakersPercentageTable from "./baker-percentage-table";
import DoughCalculator from "./dough-calculator";
import type { BakerPercentageEntry } from "./types";

type Props = Readonly<{
	ingredients: Array<Keyed<Ingredient>>;
}>;

export default function BakersPercentage({ ingredients }: Props) {
	const merged = new Map<string, BakerPercentageEntry>();

	for (const { _key, name, bakers } of ingredients) {
		if (!name || !bakers || bakers.includeInBakersMath !== true) {
			continue;
		}
		const { grams, isFlour, countsTowardHydration, hydrationFactor } = bakers;
		const effectiveHydrationFactor = hydrationFactor ?? 1;
		const part = { ingredientKey: _key, grams: grams ?? throwError(`Grams missing for ingredient: ${name}`) };
		// Merge on the clean name: in draft mode each ingredient's name carries its own stega characters.
		const key = `${stegaClean(name)}|${isFlour ? "1" : "0"}|${countsTowardHydration ? "1" : "0"}|${effectiveHydrationFactor}`;
		const existing = merged.get(key);
		if (existing) {
			merged.set(key, { ...existing, parts: [...existing.parts, part] });
			continue;
		}
		merged.set(key, {
			name,
			parts: [part],
			isFlour: isFlour ?? false,
			countsTowardHydration: countsTowardHydration ?? false,
			hydrationFactor: effectiveHydrationFactor,
			key,
		});
	}

	const entries = [...merged.values()];

	return (
		<>
			<Heading level={2}>Baker's Percentage</Heading>
			<BakersPercentageTable ingredients={entries} />
			<DoughCalculator ingredients={entries} />
		</>
	);
}
