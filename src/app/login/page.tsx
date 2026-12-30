import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/sign-in";
import { settings } from "@/lib/supabase";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next, why } = await searchParams;
  if (!settings()) redirect("/");
  return <SignInForm next={typeof next === "string" ? next : "/"} noAccess={why === "no-access"} />;
}
