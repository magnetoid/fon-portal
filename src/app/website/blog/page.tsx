import type { Metadata } from "next";
import { Blog } from "@/components/website/pages";

export const metadata: Metadata = { title: "Blog" };

export default function Page() { return <Blog />; }
