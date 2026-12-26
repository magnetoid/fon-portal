"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { changeProduction } from "@/data/production-store";
import type { Production } from "@/data/production";
import { holderOfPlot } from "@/data/site";
import { changesSince, fit, GRID, keyOf, mapOf, namesOf, place, register, reshape, sameBox, takeOff, unplaced, type Box, type Kind, type Shape } from "@/data/sitemap";
import { formatDate, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField } from "../work/fields";
import type { ProductionData } from "./parts";

type Drag = { key: string; size: boolean; x: number; y: number; dx: number; dy: number };
const LINES = { x: Array.from({ length: GRID.w / 10 - 1 }, (_, i) => (i + 1) * 10), y: Array.from({ length: GRID.h / 10 - 1 }, (_, i) => (i + 1) * 10) };

/** The plots and zones of the tables, drawn. The working map changes freely; a registered revision is frozen. */
export function SiteMapPanel({ d, traderOf }: { d: ProductionData; traderOf: (vendorId: string) => string }) {
  const { s, scope, canEdit } = d;
  const map = mapOf(s, scope);
  const [shown, setShown] = useState("");
  const [picked, setPicked] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [problem, setProblem] = useState("");
  const [toPlace, setToPlace] = useState("");
  const [registering, setRegistering] = useState(false);
  const svg = useRef<SVGSVGElement>(null);

  const revision = map.revisions.find((r) => String(r.n) === shown);
  const last = map.revisions.at(-1);
  const editing = canEdit && !revision;
  const names = revision?.names ?? namesOf(s, scope);
  // Zones first, so plots are drawn on top of them.
  const shapes = (revision?.shapes ?? map.shapes).filter((x) => keyOf(x) in names).toSorted((a, b) => Number(a.kind === "plot") - Number(b.kind === "plot"));
  const waiting = unplaced(s, scope);
  const changes = changesSince(s, scope);
  const run = (change: (x: Production) => Production | string) => { const no = changeProduction(change); setProblem(no); return !no; };
  const boxOf = (x: Shape): Box => (drag?.key !== keyOf(x) ? x : fit(drag.size ? { ...x, w: x.w + drag.dx, h: x.h + drag.dy } : { ...x, x: x.x + drag.dx, y: x.y + drag.dy }));
  const holders = (x: Shape) => (x.kind === "plot" && !revision ? holderOfPlot(s, x.id).map((h) => traderOf(h.vendorId)) : []);
  const chosen = shapes.find((x) => keyOf(x) === picked);

  function grab(e: PointerEvent, x: Shape, size: boolean) {
    setPicked(keyOf(x));
    if (!editing) return;
    e.stopPropagation();
    svg.current?.setPointerCapture?.(e.pointerId);
    setDrag({ key: keyOf(x), size, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  }
  function pull(e: PointerEvent) {
    if (!drag) return;
    const unit = (svg.current?.getBoundingClientRect().width ?? 0) / GRID.w || 1;
    setDrag({ ...drag, dx: Math.round((e.clientX - drag.x) / unit), dy: Math.round((e.clientY - drag.y) / unit) });
  }
  function drop() {
    const x = drag && shapes.find((o) => keyOf(o) === drag.key);
    if (x && !sameBox(boxOf(x), x)) { const box = boxOf(x); run((p) => reshape(p, scope, keyOf(x), box)); }
    setDrag(null);
  }
  function keys(e: KeyboardEvent, x: Shape) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPicked(picked === keyOf(x) ? "" : keyOf(x)); return; }
    const by: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!editing || !by[e.key]) return;
    e.preventDefault();
    const [dx, dy] = by[e.key];
    setPicked(keyOf(x));
    run((p) => reshape(p, scope, keyOf(x), e.shiftKey ? { ...x, w: x.w + dx, h: x.h + dy } : { ...x, x: x.x + dx, y: x.y + dy }));
  }
  const title = (x: Shape) => `${x.kind === "plot" ? "Plot" : "Zone"} ${names[keyOf(x)]}`;

  return (
    <section className="panel" aria-label="Site map">
      <header>
        <div><h2>Site map</h2><p>{last ? `Revision ${last.n}, registered ${formatDate(last.act.at.slice(0, 10))} by ${personName(last.act.by)}.` : "No revision is registered yet."}{!revision && last && changes.length ? ` ${changes.length} ${changes.length === 1 ? "change" : "changes"} since.` : ""}</p></div>
        {editing ? <button type="button" className="button button-small" onClick={() => setRegistering(true)}>Register a revision</button> : null}
      </header>
      {map.revisions.length ? <div className="map-tools"><SelectField label="Showing" value={shown} options={[{ id: "", label: "Working map" }, ...map.revisions.toReversed().map((r) => ({ id: String(r.n), label: `Revision ${r.n}, ${formatDate(r.act.at.slice(0, 10))}` }))]} onChange={(n) => { setShown(n); setPicked(""); }} /></div> : null}
      {revision?.note ? <p className="quiet">{revision.note}</p> : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {shapes.length ? (
        <div className="map-scroll" tabIndex={0} role="region" aria-label="Map drawing"><svg ref={svg} className={`site-map${editing ? " editing" : ""}`} viewBox={`0 0 ${GRID.w} ${GRID.h}`} role="group" aria-label={revision ? `Site map, revision ${revision.n}` : "Site map, working"} onPointerMove={pull} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
          {LINES.x.map((x) => <line key={`x${x}`} className="grid" x1={x} x2={x} y1={0} y2={GRID.h} />)}
          {LINES.y.map((y) => <line key={`y${y}`} className="grid" x1={0} x2={GRID.w} y1={y} y2={y} />)}
          {shapes.map((x) => { const b = boxOf(x); const by = holders(x); const on = picked === keyOf(x); return (
            <g key={keyOf(x)} role="button" tabIndex={0} aria-pressed={on} aria-label={`${title(x)}${by.length ? `, held by ${by.join(" and ")}` : ""}. ${b.w} by ${b.h} squares, ${b.x} across and ${b.y} down`} onPointerDown={(e) => grab(e, x, false)} onKeyDown={(e) => keys(e, x)}>
              <rect className={`box ${x.kind}${by.length ? " held" : ""}`} x={b.x} y={b.y} width={b.w} height={b.h} rx={x.kind === "plot" ? 0.8 : 1.5} />
              {x.kind === "plot" ? <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 0.9} textAnchor="middle">{names[keyOf(x)]}</text> : <text className="small" x={b.x + 1.2} y={b.y + 2.8}>{names[keyOf(x)]}</text>}
              {on && editing ? <rect className="corner" x={b.x + b.w - 1.6} y={b.y + b.h - 1.6} width={2.4} height={2.4} rx={0.5} onPointerDown={(e) => grab(e, x, true)} /> : null}
            </g>
          ); })}
        </svg></div>
      ) : <p className="empty">Nothing is drawn yet.{editing && waiting.length ? " Place the first plot below." : ""}</p>}
      {shapes.length ? <p className="quiet map-legend">Tinted plots are held by a trader. Dashed areas are accreditation zones.{editing ? " Drag to move, drag the corner to resize; or use the arrow keys, with Shift to resize." : ""}</p> : null}
      {chosen ? (
        <div className="map-picked">
          <div><b>{title(chosen)}</b><small>{[...holders(chosen).map((n) => `Held by ${n}`), `${chosen.w} by ${chosen.h} squares`].join(" · ")}</small></div>
          {editing ? <button type="button" className="text-button" onClick={() => { if (run((p) => takeOff(p, scope, keyOf(chosen)))) setPicked(""); }}>Take off the map<span className="sr-only">: {names[keyOf(chosen)]}</span></button> : null}
        </div>
      ) : null}
      {editing && waiting.length ? (
        <div className="map-tools">
          <SelectField label="Not on the map yet" value={waiting.some((x) => keyOf(x) === toPlace) ? toPlace : ""} empty="Choose a plot or zone" options={waiting.map((x) => ({ id: keyOf(x), label: `${x.kind === "plot" ? "Plot" : "Zone"} ${x.name}` }))} onChange={setToPlace} />
          <button type="button" className="button button-small" disabled={!waiting.some((x) => keyOf(x) === toPlace)} onClick={() => { const [kind, id] = [toPlace.split(":")[0] as Kind, toPlace.slice(toPlace.indexOf(":") + 1)]; if (run((p) => place(p, scope, kind, id))) { setPicked(toPlace); setToPlace(""); } }}>Place</button>
        </div>
      ) : null}
      {registering ? (
        <FormModal title={`Register revision ${(last?.n ?? 0) + 1} of the map`} saveLabel="Register" initial={{ note: "" }} onClose={() => setRegistering(false)} onSave={(r) => changeProduction((p, act) => register(p, scope, r.note, act))}>
          {(r, set) => (
            <>
              <p>The revision is kept as it is now. Later changes go into the next one.</p>
              {changes.length ? <ul className="map-changes">{changes.map((c) => <li key={c}>{c}</li>)}</ul> : null}
              <Area label="What changed and why, for those who read the map" value={r.note} onChange={(note) => set({ note })} />
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
