"use client";

import Fraction from "@components/ui/fraction";
import type { ScaledLine } from "@ryan-bakes/recipe-scaling";
import type { ReactNode } from "react";
import { useScaledVariant } from "./scale-context";
import { useUnits } from "./unit-context";

type Props = Readonly<{
	ingredientKey: string;
	/** The amount as written, shown at 1x in the recipe's own pan. */
	children: ReactNode;
}>;

/** An ingredient's amount for the reader's batch and pan choice, in grams or cups when they picked one. */
export default function ScaledAmount({ ingredientKey, children }: Props) {
	const variant = useScaledVariant();
	const { system, conversions } = useUnits();
	const scaled = variant?.lines[ingredientKey];
	const alternates = variant ? scaled?.alternates : conversions[ingredientKey];
	const converted = system === "written" ? undefined : alternates?.[system];
	const line: ScaledLine | undefined = converted ?? scaled;
	if (!line) {
		return <>{children}</>;
	}

	if (line.toTaste) {
		return <span>to taste</span>;
	}

	const showAmount = line.showAmount && line.amount.length > 0;
	return (
		<>
			{line.approximate && "about "}
			{showAmount && (line.display === "Fraction" ? <Fraction val={line.amount} /> : <span>{line.amount}</span>)}
			{showAmount && line.showUnit && " "}
			{line.showUnit && <span>{line.unitAbbreviation}</span>}
			{line.grams && !converted && <span> ({line.grams})</span>}
		</>
	);
}
