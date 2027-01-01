"use client";

import { createSavedState } from "./saved-state";

/** How much room the portal takes. Everybody chooses for themselves, and it stays in their browser. */
export const DENSITIES = [
  { id: "compact", label: "Compact", note: "Smaller text and little space, so more fits on the screen." },
  { id: "expanded", label: "Expanded", note: "Larger text, more space, and a wide menu with names beside the icons." },
] as const;
export type Density = (typeof DENSITIES)[number]["id"];

const store = createSavedState<Density>("fon-density-v1", "compact", (x) => DENSITIES.some((d) => d.id === x));
export const useDensity = store.use, setDensity = store.set, resetDensity = store.reset;
