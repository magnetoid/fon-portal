import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectsTasks } from "@/components/work/projects-tasks";
import { WorkRecord } from "@/components/work/work-record";

export const metadata: Metadata = { title: "Projects & Tasks" };

export default function Page() {
  return (
    <>
      <ProjectsTasks />
      <Suspense><WorkRecord /></Suspense>
    </>
  );
}
