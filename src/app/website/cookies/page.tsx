import type { Metadata } from "next";
import { CookiesPage } from "@/components/website/cookies";

export const metadata: Metadata = { title: "Cookies" };

export default function Page() { return <CookiesPage />; }
