"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

type Choice = { value: string; label: string; group: string; off: boolean };
const plain = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Every typed word has to be somewhere in the name, in any order and without accents. */
export const fits = (label: string, typed: string) => { const name = plain(label); return plain(typed).split(/\s+/).every((word) => name.includes(word)); };

/**
 * A drop-down with a search. Use it like <select>, with <option> inside.
 * The real <select> stays below: it holds the value and its label, and says both to a screen reader. Only its list is ours.
 */
export function Select({ className = "", ...props }: ComponentProps<"select">) {
  const field = useRef<HTMLSelectElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const open = (first = "") => { if (field.current && !field.current.matches(":disabled")) setTyped(first); };
  function key(e: KeyboardEvent) {
    if (e.altKey && e.key !== "ArrowDown" || e.ctrlKey || e.metaKey) return;
    const letter = e.key.length === 1 && e.key !== " ";
    if (!letter && !["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    open(letter ? e.key : "");
  }
  return (
    // A click on the label around it must not reach the browser's own list. A second click closes ours.
    <span className={`select ${className}`.trim()} onClick={(e) => { e.preventDefault(); field.current?.focus(); if (typed === null) open(); else setTyped(null); }}>
      <select {...props} ref={field} onKeyDown={key} />
      {typed === null ? null : <Choices field={field} first={typed} onClose={() => setTyped(null)} />}
    </span>
  );
}

function Choices({ field, first, onClose }: { field: RefObject<HTMLSelectElement | null>; first: string; onClose: () => void }) {
  const id = useId(), box = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null), end = useRef(onClose);
  const select = field.current!;
  const [all] = useState(() => [...select.options].map((o): Choice => ({ value: o.value, label: o.text, group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : "", off: o.disabled })));
  const [typed, setTyped] = useState(first);
  const shown = all.filter((o) => fits(o.label, typed));
  const [at, setAt] = useState(() => (first ? 0 : Math.max(0, select.selectedIndex)));
  const now = Math.min(at, shown.length - 1);
  useEffect(() => { end.current = onClose; });

  // The list lies above everything, also above an open window, so nothing cuts it off. It follows its field.
  useLayoutEffect(() => {
    const it = box.current!;
    function place() {
      const f = select.getBoundingClientRect(), wide = document.documentElement.clientWidth, high = window.innerHeight, gap = 6;
      if (!select.isConnected || f.bottom < 0 || f.top > high) return end.current();
      const below = high - f.bottom - gap * 2, above = f.top - gap * 2, up = below < 260 && above > below;
      const width = Math.min(Math.max(f.width, 230), wide - 16);
      it.style.width = `${width}px`;
      it.style.left = `${Math.max(8, Math.min(f.left, wide - width - 8))}px`;
      it.style.maxHeight = `${Math.max(150, Math.min(360, up ? above : below))}px`;
      it.style.top = up ? "auto" : `${f.bottom + gap}px`;
      it.style.bottom = up ? `${high - f.top + gap}px` : "auto";
    }
    // An older browser without this shows the list all the same, only not above everything.
    if (it.showPopover) { it.popover = "manual"; it.showPopover(); }
    place();
    // On a phone the keyboard would cover the list, so there it opens only when the search is tapped.
    if (window.matchMedia?.("(pointer: coarse)").matches) it.focus({ preventScroll: true }); else search.current?.focus({ preventScroll: true });
    const away = (e: Event) => { const x = e.target as Node; if (!it.contains(x) && !select.parentElement?.contains(x)) end.current(); };
    const moved = (e: Event) => { if (!it.contains(e.target as Node)) place(); };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("scroll", moved, true);
    window.addEventListener("resize", place);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("scroll", moved, true); window.removeEventListener("resize", place); };
  }, [select]);
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" }); }, [now, typed]);

  function close() { select.focus({ preventScroll: true }); onClose(); }
  function pick(o: Choice | undefined) {
    if (!o || o.off) return;
    close();
    if (o.value === select.value) return;
    select.value = o.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function key(e: KeyboardEvent) {
    // Neither the form nor the window around it hears these keys.
    e.stopPropagation();
    // Tab goes on from the field, as it does everywhere else.
    if (e.key === "Tab") return close();
    const last = shown.length - 1, to = { ArrowDown: now >= last ? 0 : now + 1, ArrowUp: now <= 0 ? last : now - 1, PageDown: Math.min(last, now + 8), PageUp: Math.max(0, now - 8) }[e.key];
    if (to !== undefined) setAt(to);
    else if (e.key === "Enter") pick(shown[now]);
    else if (e.key === "Escape") close();
    else return;
    e.preventDefault();
  }
  const name = select.getAttribute("aria-label") ?? select.labels?.[0]?.querySelector("span")?.textContent ?? "";
  return createPortal(
    <div ref={box} className="select-list" tabIndex={-1} onKeyDown={key} onClick={(e) => e.stopPropagation()}>
      <input ref={search} type="text" role="combobox" aria-label={`Search ${name}`.trim()} aria-expanded="true" aria-controls={id} aria-activedescendant={shown.length ? `${id}-${now}` : undefined} autoComplete="off" spellCheck={false} placeholder="Search" value={typed} onChange={(e) => { setTyped(e.target.value); setAt(0); }} />
      <div className="select-options" role="listbox" id={id} aria-label={name || "Choices"}>
        {shown.map((o, i) => (
          <div key={o.value}>
            {o.group && o.group !== shown[i - 1]?.group ? <small aria-hidden="true">{o.group}</small> : null}
            <div id={`${id}-${i}`} role="option" aria-selected={i === now} aria-disabled={o.off || undefined} data-chosen={o.value === select.value || undefined} onPointerMove={() => { if (i !== now) setAt(i); }} onClick={() => pick(o)}>{o.label || "Empty"}</div>
          </div>
        ))}
      </div>
      <p role="status">{shown.length ? "" : "Nothing found"}</p>
    </div>,
    select.closest("dialog") ?? document.body,
  );
}
