import type { Metadata } from "next";
import { Suspense } from "react";
import { NewsPage } from "@/components/website/news";

// The address can hold the visitor's own key, so it never goes to other websites.
export const metadata: Metadata = { title: "News", referrer: "no-referrer" };

export default function Page() { return <Suspense><NewsPage /></Suspense>; }
