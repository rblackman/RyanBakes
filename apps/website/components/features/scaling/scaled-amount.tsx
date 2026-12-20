"use client";

import Fraction from "@components/ui/fraction";
import type { ReactNode } from "react";
import { useScaledVariant } from "./scale-context";

type Props = Readonly<{
	ingredientKey: string;
	/** The amount as written, shown at 1x in the recipe's own pan. */
	children: ReactNode;
}>;

/** An ingredient's amount for the reader's batch and pan choice. */
export default function ScaledAmount({ ingredientKey, children }: Props) {
	const variant = useScaledVariant();
	const line = variant?.lines[ingredientKey];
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
			{line.grams && <span> ({line.grams})</span>}
		</>
	);
}
