import type { Metadata } from "next";
import { Suspense } from "react";
import { AiTeam } from "@/components/ai/team";

export const metadata: Metadata = { title: "AI employees" };

export default function Page() {
  return <Suspense><AiTeam /></Suspense>;
}
