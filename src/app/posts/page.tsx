import type { Metadata } from "next";
import { Suspense } from "react";
import { PostsScreen } from "@/components/marketing/posts";

export const metadata: Metadata = { title: "Posts & calendar" };

export default function Page() {
  return <Suspense><PostsScreen /></Suspense>;
}
