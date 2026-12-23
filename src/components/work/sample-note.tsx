"use client";

import { resetWork } from "@/data/work-store";

export function SampleNote() {
  return (
    <p className="sample-note">
      Sample work. Changes are saved in this browser only.{" "}
      <button type="button" className="text-button" onClick={() => window.confirm("Remove your changes and bring back the sample work?") && resetWork()}>Reset sample</button>
    </p>
  );
}
