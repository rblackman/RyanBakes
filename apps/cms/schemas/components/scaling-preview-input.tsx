import {
	buildScalingModel,
	multiplierLabel,
	type ScaledLine,
	type ScalingRecipe,
	type ScalingUnit,
	type ScalingVessel,
	variantKey,
} from "@ryan-bakes/recipe-scaling";
import { Card, Flex, Select, Stack, Text } from "@sanity/ui";
import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import { type ObjectInputProps, useClient, useFormValue } from "sanity";

const apiVersion = "2025-01-01";
const unitsQuery = `*[_type == "unit"]{_id, name, abbreviation, display, noUnit, noCount, kind, milliliters, rounding}`;
const vesselsQuery = `*[_type == "vessel"]{_id, name, slug, shape, diameter, bottomDiameter, length, width, bottomLength, bottomWidth, depth, capacity, maxFill, owned}`;

type Lookups = Readonly<{ units: ScalingUnit[]; vessels: ScalingVessel[] }>;

/** Units and pans with unpublished edits applied, so the preview matches what the editor sees. */
function useLookups(): Lookups | undefined {
	const client = useClient({ apiVersion });
	const [lookups, setLookups] = useState<Lookups>();

	useEffect(() => {
		let cancelled = false;
		const drafts = client.withConfig({ perspective: "drafts" });
		Promise.all([drafts.fetch<ScalingUnit[]>(unitsQuery), drafts.fetch<ScalingVessel[]>(vesselsQuery)])
			.then(([units, vessels]) => {
				if (!cancelled) {
					setLookups({ units, vessels });
				}
			})
			.catch(() => {
				if (!cancelled) {
					setLookups({ units: [], vessels: [] });
				}
			});
		return () => {
			cancelled = true;
		};
	}, [client]);

	return lookups;
}

function lineText(line: ScaledLine | undefined): string {
	if (!line) {
		return "";
	}
	if (line.toTaste) {
		return "to taste";
	}
	const parts = [
		line.approximate ? "about" : "",
		line.showAmount ? line.amount : "",
		line.showUnit ? line.unitAbbreviation : "",
		line.grams ? `(${line.grams})` : "",
	];
	return parts.filter((part) => part.length > 0).join(" ");
}

type Choice = Readonly<{ key: string; label: string; offered: boolean }>;

function ScalingPreview() {
	const document = useFormValue([]) as ScalingRecipe | undefined;
	const lookups = useLookups();
	const [selected, setSelected] = useState<string>();

	const model = useMemo(
		() => (document && lookups ? buildScalingModel(document, lookups.units, lookups.vessels) : undefined),
		[document, lookups],
	);

	const choices = useMemo<Choice[]>(() => {
		if (!model || !lookups) {
			return [];
		}
		const byId = new Map(lookups.vessels.map((vessel) => [vessel._id, vessel]));
		const base = document?.scaling?.baseVessel?._ref ? byId.get(document.scaling.baseVessel._ref) : undefined;
		const pans = [
			{ slug: undefined, label: base?.name ?? "Original pan" },
			...(document?.scaling?.vesselOptions ?? []).flatMap((option) => {
				const vessel = option.vessel?._ref ? byId.get(option.vessel._ref) : undefined;
				return vessel ? [{ slug: vessel.slug?.current ?? vessel._id, label: vessel.name ?? "Another pan" }] : [];
			}),
		];
		return pans.flatMap((pan) =>
			model.multipliers.map((multiplier) => {
				const key = variantKey(pan.slug, multiplier);
				return {
					key,
					label: `${multiplierLabel(multiplier)} in ${pan.label}`,
					offered: model.variants[key] !== undefined,
				};
			}),
		);
	}, [document, lookups, model]);

	if (!document?.scaling?.enabled) {
		return null;
	}

	if (!lookups) {
		return (
			<Card padding={3} radius={2} tone="transparent" border>
				<Text size={1} muted>
					Loading the preview…
				</Text>
			</Card>
		);
	}

	if (!model) {
		return null;
	}

	const current = model.variants[selected ?? model.baseKey] ?? model.variants[model.baseKey];
	const notOffered = choices.filter((choice) => !choice.offered);

	return (
		<Card padding={3} radius={2} tone="transparent" border>
			<Stack gap={4}>
				<Text size={1} weight="semibold">
					Preview: what readers see
				</Text>
				<Select
					value={current?.key ?? model.baseKey}
					onChange={(event: ChangeEvent<HTMLSelectElement>) => setSelected(event.currentTarget.value)}
					aria-label="Batch and pan to preview"
				>
					{choices
						.filter((choice) => choice.offered)
						.map((choice) => (
							<option key={choice.key} value={choice.key}>
								{choice.label}
							</option>
						))}
				</Select>
				{current?.serves && (
					<Text size={1} muted>
						Serves {current.serves}
					</Text>
				)}
				<Stack gap={2}>
					{(document.ingredients ?? []).map((ingredient) => (
						<Flex key={ingredient._key} gap={3} justify="space-between">
							<Text size={1}>{ingredient.name ?? "Unnamed ingredient"}</Text>
							<Text size={1} muted>
								{lineText(current?.lines[ingredient._key])}
							</Text>
						</Flex>
					))}
				</Stack>
				{(current?.notes.length ?? 0) > 0 && (
					<Stack gap={2}>
						{current?.notes.map((note) => (
							<Text key={note} size={1} muted>
								{note}
							</Text>
						))}
					</Stack>
				)}
				{notOffered.length > 0 && (
					<Text size={1} muted>
						Not offered, because it needs more pans than you own, would overfill the pot, or the pan has no size:{" "}
						{notOffered.map((choice) => choice.label).join(", ")}.
					</Text>
				)}
			</Stack>
		</Card>
	);
}

/**
 * The recipe's Scaling settings with a live preview under them: pick any batch and pan and see each
 * ingredient's amount as readers will, before publishing.
 */
export default function ScalingPreviewInput(props: ObjectInputProps) {
	return (
		<Stack gap={4}>
			{props.renderDefault(props)}
			<ScalingPreview />
		</Stack>
	);
}
