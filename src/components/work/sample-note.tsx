"use client";

import { isSignedIn } from "@/data/me";
import { resetWork } from "@/data/work-store";

export function SampleNote() {
  return (
    <p className="sample-note">
      {isSignedIn() ? "Sample work, and what you add to it, stays in this browser only. Everything else is shared with the people in its event." : "Sample work. Changes are saved in this browser only."}{" "}
      <button type="button" className="text-button" onClick={() => window.confirm(isSignedIn() ? "Remove your changes to the sample work? Shared work stays." : "Remove your changes and bring back the sample work?") && resetWork()}>Reset sample</button>
    </p>
  );
}
