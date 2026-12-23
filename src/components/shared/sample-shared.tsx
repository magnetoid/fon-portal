"use client";

import { resetShared } from "@/data/shared-store";

export function SharedNote({ children }: { children: string }) {
  return (
    <p className="sample-note">
      {children}{" "}
      <button type="button" className="text-button" onClick={() => window.confirm("Remove your pages, messages and calendar dates, and bring back the samples?") && resetShared()}>Reset pages, chat and dates</button>
    </p>
  );
}
