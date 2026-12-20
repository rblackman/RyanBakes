"use client";

import type { ScaleVariant, ScalingModel } from "@ryan-bakes/recipe-scaling";
import { variantKey } from "@ryan-bakes/recipe-scaling";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, type ReactNode, Suspense, useCallback, useContext, useMemo } from "react";

type ScaleState = Readonly<{
	model: ScalingModel | undefined;
	variant: ScaleVariant | undefined;
	choose: ((panSlug: string | undefined, multiplier: number) => void) | undefined;
}>;

const ScaleContext = createContext<ScaleState>({ model: undefined, variant: undefined, choose: undefined });

/** The batch and pan the reader picked. `variant` is undefined when the recipe doesn't scale. */
export function useScale(): ScaleState {
	return useContext(ScaleContext);
}

/** The current choice's variant, or undefined while the recipe shows as written. */
export function useScaledVariant(): ScaleVariant | undefined {
	const { variant } = useScale();
	return variant && !variant.isBase ? variant : undefined;
}

type Props = Readonly<{ model: ScalingModel | undefined; children: ReactNode }>;

function FromSearchParams({ model, children }: Props & Readonly<{ model: ScalingModel }>) {
	const searchParams = useSearchParams();
	const pathname = usePathname();

	const scale = Number(searchParams.get("scale") ?? "1");
	const pan = searchParams.get("pan") ?? undefined;
	const variant = model.variants[variantKey(pan, scale)] ?? model.variants[model.baseKey];

	const choose = useCallback(
		(panSlug: string | undefined, multiplier: number) => {
			const params = new URLSearchParams(searchParams.toString());
			params.delete("scale");
			params.delete("pan");
			if (multiplier !== 1) {
				params.set("scale", String(multiplier));
			}
			if (panSlug) {
				params.set("pan", panSlug);
			}
			const query = params.toString();
			// Every choice is already on the page, so update the address without a navigation or a server
			// request. Next.js keeps useSearchParams in step with replaceState.
			// Keep a step link such as #step-3.
			const address = `${pathname}${query ? `?${query}` : ""}${window.location.hash}`;
			window.history.replaceState(null, "", address);
		},
		[pathname, searchParams],
	);

	const state = useMemo(() => ({ model, variant, choose }), [model, variant, choose]);
	return <ScaleContext value={state}>{children}</ScaleContext>;
}

/**
 * Holds the reader's batch and pan choice, read from `?scale=` and `?pan=`. The page is static, so the
 * server renders the recipe as written; the choice applies once the page loads in the browser.
 */
export default function ScaleProvider({ model, children }: Props) {
	if (!model) {
		return <>{children}</>;
	}

	const written: ScaleState = { model, variant: model.variants[model.baseKey], choose: undefined };
	return (
		<Suspense fallback={<ScaleContext value={written}>{children}</ScaleContext>}>
			<FromSearchParams model={model}>{children}</FromSearchParams>
		</Suspense>
	);
}
