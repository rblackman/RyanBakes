"use client";

import type { ReactNode } from "react";
import { useScaledVariant } from "./scale-context";

/** The serving count for the reader's batch and pan choice. */
export default function ScaledServes({ children }: Readonly<{ children: ReactNode }>) {
	const variant = useScaledVariant();
	return <>{variant?.serves ?? children}</>;
}
