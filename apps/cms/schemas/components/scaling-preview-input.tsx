import {
	buildScalingModel,
	multiplierLabel,
	type ScaledLine,
	type ScalingIngredient,
	type ScalingRecipe,
	type ScalingUnit,
	type ScalingVessel,
	variantKey,
} from "@ryan-bakes/recipe-scaling";
import { Button, Card, Flex, Select, Stack, Text } from "@sanity/ui";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { type ObjectInputProps, useClient, useFormValue } from "sanity";

const apiVersion = "2025-01-01";
const unitsQuery = `*[_type == "unit"]{_id, name, abbreviation, display, noUnit, noCount, kind, milliliters, rounding}`;
const vesselsQuery = `*[_type == "vessel"]{_id, name, slug, shape, diameter, bottomDiameter, length, width, bottomLength, bottomWidth, depth, capacity, maxFill, owned}`;

type Lookups = Readonly<{ units: ScalingUnit[]; vessels: ScalingVessel[] }>;

type LookupState =
	| Readonly<{ status: "loading" }>
	| Readonly<{ status: "failed"; retry: () => void }>
	| Readonly<{ status: "ready"; lookups: Lookups }>;

/**
 * Units and pans with unpublished edits applied, so the preview matches what the editor sees. Loads
 * again whenever a unit or pan changes, so an open preview follows edits made in another pane.
 */
function useLookups(): LookupState {
	const client = useClient({ apiVersion });
	const [state, setState] = useState<LookupState>({ status: "loading" });
	const [round, setRound] = useState(0);
	const retry = useCallback(() => setRound((value) => value + 1), []);

	useEffect(() => {
		const subscription = client
			.listen(`*[_type in ["unit", "vessel"]]`, {}, { includeResult: false, visibility: "query" })
			.subscribe({ next: () => setRound((value) => value + 1), error: () => undefined });
		return () => subscription.unsubscribe();
	}, [client]);

	useEffect(() => {
		let cancelled = false;
		const drafts = client.withConfig({ perspective: "drafts" });
		// `round` changes on a retry or an edit to a unit or pan; reading it here loads again.
		if (round < 0) {
			return;
		}
		Promise.all([drafts.fetch<ScalingUnit[]>(unitsQuery), drafts.fetch<ScalingVessel[]>(vesselsQuery)])
			.then(([units, vessels]) => {
				if (!cancelled) {
					setState({ status: "ready", lookups: { units, vessels } });
				}
			})
			.catch(() => {
				if (!cancelled) {
					setState({ status: "failed", retry });
				}
			});
		return () => {
			cancelled = true;
		};
	}, [client, round, retry]);

	return state;
}

/** An ingredient's amount as written, the way the site shows it at 1x in the recipe's own pan. */
function writtenText(ingredient: ScalingIngredient, units: ReadonlyArray<ScalingUnit>): string {
	const unit = units.find(({ _id }) => _id === ingredient.unit?._ref);
	const amount = unit?.noCount ? "" : (ingredient.amount ?? "").trim();
	const unitText = unit && !unit.noUnit ? (unit.abbreviation ?? "") : "";
	return [amount, unitText].filter((part) => part.length > 0).join(" ");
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
	const lookupState = useLookups();
	const lookups = lookupState.status === "ready" ? lookupState.lookups : undefined;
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

	if (lookupState.status === "failed") {
		return (
			<Card padding={3} radius={2} tone="caution" border>
				<Flex align="center" gap={3} justify="space-between">
					<Text size={1}>The preview couldn't load your units and pans.</Text>
					<Button text="Try again" mode="ghost" fontSize={1} onClick={lookupState.retry} />
				</Flex>
			</Card>
		);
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
				{(current?.isBase ? document.serves : current?.serves) && (
					<Text size={1} muted>
						Serves {current?.isBase ? document.serves : current?.serves}
					</Text>
				)}
				<Stack gap={2}>
					{(document.ingredients ?? []).map((ingredient) => (
						<Flex key={ingredient._key} gap={3} justify="space-between">
							<Text size={1}>{ingredient.name ?? "Unnamed ingredient"}</Text>
							<Text size={1} muted>
								{/* As on the site, the recipe as written shows each amount exactly as typed. */}
								{current?.isBase ? writtenText(ingredient, lookups.units) : lineText(current?.lines[ingredient._key])}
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
