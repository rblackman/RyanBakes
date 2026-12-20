"use client";

import styles from "./scale-picker.module.css";
import type { MeasureChoice } from "./unit-context";
import { useUnits } from "./unit-context";

const labels: Readonly<Record<MeasureChoice, string>> = {
	written: "As written",
	grams: "Grams",
	volume: "Cups",
};

/** Switches amounts between the recipe as written, grams, and cups. Only rendered when something converts. */
export default function UnitToggle() {
	const { system, available, choose } = useUnits();
	if (available.length === 0) {
		return null;
	}

	const options: MeasureChoice[] = ["written", ...available];
	return (
		<section className={styles.picker} aria-label="Measure ingredients">
			<fieldset className={styles.group}>
				<legend className={styles.label}>Measure</legend>
				{options.map((option) => (
					<button
						key={option}
						type="button"
						className={styles.choice}
						aria-pressed={system === option}
						onClick={() => choose(option)}
					>
						{labels[option]}
					</button>
				))}
			</fieldset>
			{system !== "written" && (
				<p className={styles.hint}>Conversions are close, not exact. Anything without a conversion stays as written.</p>
			)}
		</section>
	);
}
