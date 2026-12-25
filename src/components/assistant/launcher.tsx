"use client";

import { lazy, Suspense, useRef, useState } from "react";
import { isStaff } from "@/data/dashboard";
import { Icon } from "../icon";
import { useWorkspace } from "../workspace";

/** Loaded on the first click, so visitors of the public website never download it. */
const Panel = lazy(() => import("./panel"));

export function Assistant() {
  const { roleId } = useWorkspace();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!isStaff(roleId)) return null;
  return (
    <>
      {open ? <Suspense fallback={null}><Panel onClose={() => { setOpen(false); button.current?.focus(); }} /></Suspense> : null}
      <button ref={button} type="button" className="assistant" aria-expanded={open} aria-label={open ? "Hide assistant" : "Assistant"} onClick={() => setOpen(!open)}><Icon name="brain" size={18} />{open ? "Hide assistant" : "Assistant"}</button>
    </>
  );
}
