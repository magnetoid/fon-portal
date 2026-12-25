"use client";

import { type MouseEvent } from "react";
import { longDate } from "@/data/website";

/** Prints one part of the page: the element with `target` as its id, or else the nearest `data-print`, section or article around the button. */
export function PrintButton({ about, target, label = "Print or save as PDF", className = "text-button" }: { about: string; target?: string; label?: string; className?: string }) {
  function print(e: MouseEvent<HTMLButtonElement>) {
    const part = target ? document.getElementById(target) : e.currentTarget.closest<HTMLElement>("[data-print], section, article");
    if (!part) return;
    // Paper cannot be opened, so everything folded is opened first and folded back afterwards.
    const folded = [...part.querySelectorAll<HTMLDetailsElement>("details:not([open])")];
    folded.forEach((x) => { x.open = true; });
    part.dataset.printing = ["Freaks of Nature", about, `Printed ${longDate(new Date().toISOString().slice(0, 10))}`].filter(Boolean).join(" · ");
    window.addEventListener("afterprint", () => {
      delete part.dataset.printing;
      folded.forEach((x) => { x.open = false; });
    }, { once: true });
    window.print();
  }
  return <button type="button" className={className} onClick={print}>{label}</button>;
}
