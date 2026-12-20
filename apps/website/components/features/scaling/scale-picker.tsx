"use client";

import { multiplierLabel, variantKey } from "@ryan-bakes/recipe-scaling";
import { useScale } from "./scale-context";
import styles from "./scale-picker.module.css";

/** Batch size and pan buttons. Only rendered for recipes with more than one choice. */
export default function ScalePicker() {
	const { model, variant, choose } = useScale();
	if (!model || !variant || Object.keys(model.variants).length < 2) {
		return null;
	}

	const panSlug = variant.panSlug;
	const isOn = (slug: string | undefined, multiplier: number) => model.variants[variantKey(slug, multiplier)];
	const pick = (slug: string | undefined, multiplier: number) => {
		choose?.(slug, multiplier);
	};

	return (
		<section className={styles.picker} aria-label="Scale this recipe">
			<fieldset className={styles.group}>
				<legend className={styles.label}>Batch</legend>
				{model.multipliers.map((multiplier) => {
					const available = isOn(panSlug, multiplier) !== undefined;
					return (
						<button
							key={multiplier}
							type="button"
							className={styles.choice}
							aria-pressed={variant.multiplier === multiplier}
							disabled={!available || choose === undefined}
							onClick={() => pick(panSlug, multiplier)}
						>
							{multiplierLabel(multiplier)}
						</button>
					);
				})}
			</fieldset>
			{model.pans.length > 1 && (
				<fieldset className={styles.group}>
					<legend className={styles.label}>Pan</legend>
					{model.pans.map((pan) => {
						// Keep the batch size when it fits the new pan; otherwise 1x, or the first size that fits.
						const multiplier =
							[variant.multiplier, 1, ...model.multipliers].find((value) => isOn(pan.slug, value)) ?? 1;
						return (
							<button
								key={pan.slug ?? "base"}
								type="button"
								className={styles.choice}
								aria-pressed={panSlug === pan.slug}
								disabled={isOn(pan.slug, multiplier) === undefined || choose === undefined}
								onClick={() => pick(pan.slug, multiplier)}
							>
								{pan.label}
							</button>
						);
					})}
				</fieldset>
			)}
			<div aria-live="polite">
				{variant.notes.length > 0 && (
					<ul className={styles.notes}>
						{variant.notes.map((note) => (
							<li key={note}>{note}</li>
						))}
					</ul>
				)}
			</div>
		</section>
	);
}
