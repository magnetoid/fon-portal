import type { Metadata } from "next";
import { WelcomeForm } from "@/components/portal/welcome";

export const metadata: Metadata = { title: "Your invitation", referrer: "no-referrer", robots: { index: false } };

export default function Page() {
  return <WelcomeForm />;
}
