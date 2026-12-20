"use client";

import { useScale, useScaledVariant } from "@components/features/scaling/scale-context";
import table from "@components/ui/table/table.module.css";
import {
	type DoughLine,
	flourForDoughWeight,
	gramsForFlour,
	hydrationPercent,
	setPercent,
	toDoughLines,
	totalFlour,
} from "@ryan-bakes/recipe-scaling";
import { useId, useState } from "react";
import styles from "./dough-calculator.module.css";
import NumberField from "./number-field";
import { type BakerPercentageEntry, weigh } from "./types";

type Props = Readonly<{ ingredients: ReadonlyArray<BakerPercentageEntry> }>;

type Start = Readonly<{ lines: DoughLine[]; flour: number; pans: number }>;

type CalculatorProps = Readonly<{
	start: Start;
	names: ReadonlyMap<string, string>;
}>;

function Calculator({ start, names }: CalculatorProps) {
	const id = useId();
	const [lines, setLines] = useState<DoughLine[]>(start.lines);
	const [flour, setFlour] = useState(start.flour);
	const [pans, setPans] = useState(start.pans);

	const grams = gramsForFlour(lines, flour);
	const dough = [...grams.values()].reduce((sum, value) => sum + value, 0);
	const hydration = hydrationPercent(lines);

	const fromDough = (total: number) => {
		const next = flourForDoughWeight(lines, total);
		if (next !== undefined) {
			setFlour(next);
		}
	};

	const reset = () => {
		setLines(start.lines);
		setFlour(start.flour);
		setPans(start.pans);
	};

	return (
		<>
			<div className={styles.fields}>
				<label htmlFor={`${id}-flour`}>Total flour (g)</label>
				<NumberField id={`${id}-flour`} value={flour} digits={0} onChange={setFlour} />
				<label htmlFor={`${id}-dough`}>Total dough (g)</label>
				<NumberField id={`${id}-dough`} value={dough} digits={0} onChange={fromDough} />
				<label htmlFor={`${id}-pans`}>Pans</label>
				<NumberField
					id={`${id}-pans`}
					value={pans}
					digits={0}
					min={1}
					max={24}
					step={1}
					onChange={(value) => setPans(Math.max(1, Math.round(value)))}
				/>
				<label htmlFor={`${id}-per-pan`}>Dough per pan (g)</label>
				<NumberField
					id={`${id}-per-pan`}
					value={dough / pans}
					digits={0}
					onChange={(value) => fromDough(value * pans)}
				/>
			</div>
			<p className={styles.hydration} aria-live="polite">
				<strong>{hydration.toFixed(1)}%</strong> hydration
			</p>
			<div className={table.wrap}>
				<table className={table.table}>
					<caption className="sr">Dough calculator</caption>
					<thead>
						<tr>
							<th scope="col">Ingredient</th>
							<th scope="col" className={table.num}>
								Baker's %
							</th>
							<th scope="col" className={table.num}>
								Grams
							</th>
						</tr>
					</thead>
					<tbody>
						{lines.map((line) => {
							const name = names.get(line.key) ?? "";
							return (
								<tr key={line.key}>
									<td>{name}</td>
									<td className={table.num}>
										<NumberField
											id={`${id}-${line.key}`}
											label={`${name} baker's percentage`}
											value={line.percent}
											digits={1}
											max={line.isFlour ? 100 : undefined}
											className={styles.percent}
											onChange={(value) => setLines((current) => setPercent(current, line.key, value))}
										/>
									</td>
									<td className={table.num}>{(grams.get(line.key) ?? 0).toFixed(0)}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<button type="button" className={styles.reset} onClick={reset}>
				Reset to the recipe
			</button>
		</>
	);
}

/**
 * Lets the reader work out a dough of their own from the baker's percentages, starting from the batch
 * and pan picked above. Edits stay in the calculator and don't change the ingredient list.
 */
export default function DoughCalculator({ ingredients }: Props) {
	const { model, variant } = useScale();
	const scaled = useScaledVariant();
	// Only recipes that turn scaling on get the calculator, so the rest render as before.
	if (!model) {
		return null;
	}
	const weighed = weigh(ingredients, scaled?.factors);
	const lines = toDoughLines(
		weighed.map(({ key, grams, isFlour, countsTowardHydration, hydrationFactor }) => ({
			key,
			grams,
			isFlour,
			hydrationFactor: countsTowardHydration ? hydrationFactor : 0,
		})),
	);
	if (!lines) {
		return null;
	}

	const names = new Map(weighed.map(({ key, name }) => [key, name]));
	const start: Start = {
		lines,
		flour: totalFlour(weighed.map(({ key, grams, isFlour }) => ({ key, grams, isFlour, hydrationFactor: 0 }))),
		pans: variant?.pans ?? 1,
	};

	return (
		<details className={styles.calculator}>
			<summary>Dough calculator</summary>
			<p className={styles.intro}>
				Starts from the batch above. Change the flour, the dough weight or a percentage; the ingredient list stays as it
				is.
			</p>
			{/* A new choice above starts the calculator over from that batch. */}
			<Calculator key={variant?.key ?? "written"} start={start} names={names} />
		</details>
	);
}
