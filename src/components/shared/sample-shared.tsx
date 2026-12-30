"use client";

import { isSignedIn } from "@/data/me";
import { resetShared } from "@/data/shared-store";

/** `shared` is what somebody who is signed in reads instead. */
export function SharedNote({ children, shared }: { children: string; shared: string }) {
  return (
    <p className="sample-note">
      {isSignedIn() ? shared : children}{" "}
      <button type="button" className="text-button" onClick={() => window.confirm(isSignedIn() ? "Bring back the sample pages, messages and dates? What you share with others stays." : "Remove your pages, messages and calendar dates, and bring back the samples?") && resetShared()}>{isSignedIn() ? "Reset the samples" : "Reset pages, chat and dates"}</button>
    </p>
  );
}
