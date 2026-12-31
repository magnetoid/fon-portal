import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { MyPortal } from "@/components/portal/my-portal";
import { settings } from "@/lib/supabase";

export const metadata: Metadata = { title: "My portal", robots: { index: false } };

export default async function Page() {
  await connection();
  if (!settings()) return <main id="content" className="page"><div className="notice"><h1>My portal</h1><p>Sign-in is not switched on here. Staff can look at a sample under Outside access.</p></div></main>;
  return <Suspense><MyPortal /></Suspense>;
}
