import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: { absolute: "Freaks of Nature", template: "%s · Freaks of Nature" }, robots: { index: false, follow: false } };

export default function WebsiteLayout({ children }: { children: ReactNode }) { return children; }
