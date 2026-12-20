import {
	buildScalingModel,
	type LineAlternates,
	multiplierLabel,
	normalizeAmountToFractions,
	type ScaledLine,
	type ScalingIngredient,
	type ScalingRecipe,
	type ScalingUnit,
	type ScalingVessel,
	type ScalingWeight,
	unitConversions,
	variantKey,
} from "@ryan-bakes/recipe-scaling";
import { Button, Card, Flex, Select, Stack, Text } from "@sanity/ui";
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { type ObjectInputProps, useClient, useFormValue } from "sanity";

// The drafts perspective needs API version 2025-02-19 or later.
const apiVersion = "2025-02-19";
const unitsQuery = `*[_type == "unit"]{_id, name, abbreviation, display, noUnit, noCount, kind, milliliters, grams, rounding}`;
// How long to wait after the last edit to a unit, pan or weight before loading them again.
const reloadDelayMs = 750;
const weightsQuery = `*[_type == "ingredientWeight"]{_id, name, gramsPerCup, gramsEach, gramsMin, gramsMax}`;
const vesselsQuery = `*[_type == "vessel"]{_id, name, slug, shape, diameter, bottomDiameter, length, width, bottomLength, bottomWidth, depth, capacity, maxFill, owned}`;

type Lookups = Readonly<{ units: ScalingUnit[]; vessels: ScalingVessel[]; weights: ScalingWeight[] }>;

type LookupState =
	| Readonly<{ status: "loading" }>
	| Readonly<{ status: "failed"; retry: () => void }>
	| Readonly<{ status: "ready"; lookups: Lookups; following: boolean; retry: () => void }>;

/**
 * Units and pans with unpublished edits applied, so the preview matches what the editor sees. Loads
 * again whenever a unit or pan changes, so an open preview follows edits made in another pane.
 */
function useLookups(): LookupState {
	const client = useClient({ apiVersion });
	const [state, setState] = useState<LookupState>({ status: "loading" });
	const [round, setRound] = useState(0);
	const [listenRound, setListenRound] = useState(0);
	const [following, setFollowing] = useState(true);
	const retry = useCallback(() => {
		setRound((value) => value + 1);
		setListenRound((value) => value + 1);
	}, []);

	useEffect(() => {
		// `listenRound` changes on a retry, which starts a new subscription after one failed.
		if (listenRound < 0) {
			return;
		}
		setFollowing(true);
		// An import changes hundreds of weights at once; load again once the burst has settled.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const subscription = client
			.listen(`*[_type in ["unit", "vessel", "ingredientWeight"]]`, {}, { includeResult: false, visibility: "query" })
			.subscribe({
				next: () => {
					clearTimeout(timer);
					timer = setTimeout(() => setRound((value) => value + 1), reloadDelayMs);
				},
				error: () => setFollowing(false),
			});
		return () => {
			clearTimeout(timer);
			subscription.unsubscribe();
		};
	}, [client, listenRound]);

	useEffect(() => {
		let cancelled = false;
		const drafts = client.withConfig({ perspective: "drafts" });
		// `round` changes on a retry or an edit to a unit, pan or ingredient weight; reading it here loads again.
		if (round < 0) {
			return;
		}
		Promise.all([
			drafts.fetch<ScalingUnit[]>(unitsQuery),
			drafts.fetch<ScalingVessel[]>(vesselsQuery),
			drafts.fetch<ScalingWeight[]>(weightsQuery),
		])
			.then(([units, vessels, weights]) => {
				if (!cancelled) {
					setState({ status: "ready", lookups: { units, vessels, weights }, following: true, retry });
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

	return state.status === "ready" ? { ...state, following } : state;
}

/** An ingredient's amount as written, the way the site shows it at 1x in the recipe's own pan. */
function writtenText(ingredient: ScalingIngredient, units: ReadonlyArray<ScalingUnit>): string {
	const unit = units.find(({ _id }) => _id === ingredient.unit?._ref);
	const typed = (ingredient.amount ?? "").trim();
	const amount = unit?.noCount ? "" : unit?.display === "Fraction" ? normalizeAmountToFractions(typed) : typed;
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
		line.showAmount ? (line.display === "Fraction" ? normalizeAmountToFractions(line.amount) : line.amount) : "",
		line.showUnit ? line.unitAbbreviation : "",
		line.grams ? `(${line.grams})` : "",
	];
	return parts.filter((part) => part.length > 0).join(" ");
}

/** The same amount in grams and in cups, as the site's measuring switch shows it, e.g. "(100 g · 1/2 C)". */
function conversionText(alternates: LineAlternates | undefined): string {
	const parts = [alternates?.grams, alternates?.volume].flatMap((line) => (line ? [lineText(line)] : []));
	return parts.length > 0 ? ` (${parts.join(" · ")})` : "";
}

type Choice = Readonly<{ key: string; label: string; offered: boolean }>;

function ScalingPreview() {
	const document = useFormValue([]) as ScalingRecipe | undefined;
	const lookupState = useLookups();
	const lookups = lookupState.status === "ready" ? lookupState.lookups : undefined;
	const [selected, setSelected] = useState<string>();

	const model = useMemo(
		() =>
			document && lookups ? buildScalingModel(document, lookups.units, lookups.vessels, lookups.weights) : undefined,
		[document, lookups],
	);

	const conversions = useMemo(
		() => (document && lookups ? unitConversions(document, lookups.units, lookups.weights) : {}),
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
				// The model skips another entry for the base pan, so the preview does too.
				return vessel && vessel._id !== base?._id
					? [{ slug: vessel.slug?.current ?? vessel._id, label: vessel.name ?? "Another pan" }]
					: [];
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
				{lookupState.status === "ready" && !lookupState.following && (
					<Flex align="center" gap={3} justify="space-between">
						<Text size={1} muted>
							The preview stopped following pan and unit edits.
						</Text>
						<Button text="Reconnect" mode="ghost" fontSize={1} onClick={lookupState.retry} />
					</Flex>
				)}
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
								{conversionText(
									current?.isBase ? conversions[ingredient._key] : current?.lines[ingredient._key]?.alternates,
								)}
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
