"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The links between the screens of one area. On a phone they are one row that scrolls sideways,
 *  so the current one is brought into sight when it changes. */
export function TabRow({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  const row = useRef<HTMLElement>(null);
  const shown = useRef("");
  useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>("[aria-current]");
    const href = current?.getAttribute("href") ?? "";
    if (!row.current || !current || href === shown.current) return;
    shown.current = href;
    row.current.scrollLeft = current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2;
  });
  return <nav ref={row} className={`setup-nav ${className}`.trim()} aria-label={label}>{children}</nav>;
}
