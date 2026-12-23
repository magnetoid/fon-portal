import type { Metadata } from "next";
import { Suspense } from "react";
import { MyWork } from "@/components/work/my-work";
import { WorkRecord } from "@/components/work/work-record";

export const metadata: Metadata = { title: "My Work" };

export default function Page() {
  return (
    <>
      <MyWork />
      <Suspense><WorkRecord /></Suspense>
    </>
  );
}
