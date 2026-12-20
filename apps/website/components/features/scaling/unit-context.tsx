"use client";

import type { LineAlternates, UnitSystem } from "@ryan-bakes/recipe-scaling";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useSyncExternalStore } from "react";

/** How the reader wants amounts measured: as the recipe is written, in grams, or in cups and spoons. */
export type MeasureChoice = "written" | UnitSystem;

type UnitState = Readonly<{
	/** The reader's choice, or "written" when this recipe has nothing to show in it. */
	system: MeasureChoice;
	/** The systems this recipe's ingredients convert to. Empty when nothing converts. */
	available: ReadonlyArray<UnitSystem>;
	/** Each ingredient's amount as written, converted, by ingredient key. */
	conversions: Readonly<Record<string, LineAlternates>>;
	choose: (system: MeasureChoice) => void;
}>;

const storageKey = "ryan-bakes:measure";
const listeners = new Set<() => void>();

function readChoice(): MeasureChoice {
	try {
		const saved = window.localStorage.getItem(storageKey);
		return saved === "grams" || saved === "volume" ? saved : "written";
	} catch {
		// Storage can be off (private windows, blocked cookies); the recipe then shows as written.
		return "written";
	}
}

function writeChoice(system: MeasureChoice) {
	try {
		if (system === "written") {
			window.localStorage.removeItem(storageKey);
		} else {
			window.localStorage.setItem(storageKey, system);
		}
	} catch {
		// Keep the choice for this page even when it can't be saved.
	}
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	const onStorage = (event: StorageEvent) => {
		if (event.key === storageKey) {
			listener();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

// The page is static, so the server renders the recipe as written and the saved choice applies once it loads.
const serverChoice = (): MeasureChoice => "written";

const UnitContext = createContext<UnitState>({
	system: "written",
	available: [],
	conversions: {},
	choose: () => {},
});

export function useUnits(): UnitState {
	return useContext(UnitContext);
}

type Props = Readonly<{ conversions: Readonly<Record<string, LineAlternates>>; children: ReactNode }>;

/** Holds the reader's grams or cups choice, kept across recipes in the browser. */
export default function UnitProvider({ conversions, children }: Props) {
	const saved = useSyncExternalStore(subscribe, readChoice, serverChoice);

	const available = useMemo(() => {
		const lines = Object.values(conversions);
		const systems: UnitSystem[] = [];
		if (lines.some((line) => line.grams)) {
			systems.push("grams");
		}
		if (lines.some((line) => line.volume)) {
			systems.push("volume");
		}
		return systems;
	}, [conversions]);

	const choose = useCallback((system: MeasureChoice) => writeChoice(system), []);
	const system: MeasureChoice = saved !== "written" && available.includes(saved) ? saved : "written";

	const state = useMemo(() => ({ system, available, conversions, choose }), [system, available, conversions, choose]);
	return <UnitContext value={state}>{children}</UnitContext>;
}
