"use client";

import { useState, type KeyboardEvent } from "react";

type Option = { id: string; label: string; hint?: string };

/** A small menu under a text box. The box keeps the focus; arrows, Enter and Escape work from there. */
export function usePickList(label: string, options: readonly Option[], onPick: (id: string) => void) {
  const [active, setActive] = useState(0);
  const [closedFor, setClosedFor] = useState("");
  const key = options.map((o) => o.id).join();
  const open = options.length > 0 && closedFor !== key;
  const index = Math.min(active, options.length - 1);
  /** True when the menu used the key. */
  function onKey(event: KeyboardEvent): boolean {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") setActive((index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    else if (event.key === "Enter" || event.key === "Tab") { onPick(options[index].id); setActive(0); }
    else if (event.key === "Escape") setClosedFor(key);
    else return false;
    event.preventDefault();
    return true;
  }
  const list = open ? (
    <div className="pick-list" role="listbox" aria-label={label}>
      {options.map((o, i) => (
        <div key={o.id} role="option" aria-selected={i === index} onMouseDown={(e) => { e.preventDefault(); onPick(o.id); setActive(0); }}>
          <b>{o.label}</b>{o.hint ? <> <small>{o.hint}</small></> : null}
        </div>
      ))}
    </div>
  ) : null;
  return { list, onKey, reopen: () => setClosedFor("") };
}
