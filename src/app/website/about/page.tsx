import type { Metadata } from "next";
import { About } from "@/components/website/pages";

export const metadata: Metadata = { title: "About us" };

export default function Page() { return <About />; }
