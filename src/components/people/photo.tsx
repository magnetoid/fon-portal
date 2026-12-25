"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Person } from "@/data/people";
import { changePeople, usePeople } from "@/data/people-store";
import { fileProblem, maxZoom, move, removePhoto, setPhoto, SIDE, squareOf, START, tooSmall, TYPES, zoomTo, type Crop, type Size } from "@/data/photo";
import { toast } from "../toast";
import { Modal } from "../work/modal";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
/** A face or, without one, the initials. The name always stands next to it, so it is left out for screen readers. */
export function Avatar({ person, size }: { person: Pick<Person, "name" | "photo">; size?: "large" }) {
  return <i className={`avatar${size ? " avatar-large" : ""}`} aria-hidden="true">{person.photo ? <img src={person.photo} alt="" draggable={false} /> : initials(person.name) || "–"}</i>;
}
/** For places that only know the id of a person. */
export function AvatarOf({ id, name }: { id: string | null; name: string }) {
  const photo = usePeople().find((p) => p.id === id)?.photo;
  return <Avatar person={{ name: id ? name : "", photo }} />;
}

export function PhotoField({ me }: { me: Person }) {
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  function choose(f: File | undefined) {
    if (input.current) input.current.value = "";
    if (!f) return;
    const no = fileProblem(f);
    setProblem(no);
    if (!no) setFile(f);
  }
  return (
    <div className="photo-field">
      <Avatar person={me} size="large" />
      <div>
        <div className="inline-actions wrap">
          <button type="button" className="button button-small" onClick={() => input.current?.click()}>{me.photo ? "Change photo" : "Add a photo"}</button>
          {me.photo ? <button type="button" className="text-button" onClick={() => setProblem(changePeople((all) => removePhoto(all, me.id)))}>Remove photo</button> : null}
        </div>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Photo file" accept={TYPES.join(",")} onChange={(e) => choose(e.target.files?.[0])} />
        <p className="quiet">Colleagues see it next to your name. Only the square you choose is kept.</p>
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      </div>
      {file ? <Cropper file={file} onClose={() => setFile(null)} onProblem={setProblem} onSave={(photo) => changePeople((all) => setPhoto(all, me.id, photo))} /> : null}
    </div>
  );
}

const STEP = 0.04;
function Cropper({ file, onClose, onSave, onProblem }: { file: File; onClose: () => void; onSave: (photo: string) => string; onProblem: (text: string) => void }) {
  const [src, setSrc] = useState("");
  const [size, setSize] = useState<Size | null>(null);
  const [crop, setCrop] = useState<Crop>(START);
  const [problem, setProblem] = useState("");
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { const url = URL.createObjectURL(file); setSrc(url); return () => URL.revokeObjectURL(url); }, [file]);
  // A file that is no picture, or a too small one, goes back to the profile with the reason.
  const refuse = (text: string, dialog: Element | null) => { onProblem(text); (dialog as HTMLDialogElement | null)?.close(); };
  const s = size ? squareOf(size, crop) : null;
  const top = size ? maxZoom(size) : 1;

  function down(e: PointerEvent<HTMLDivElement>) { e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }
  function pull(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !size) return;
    const frame = e.currentTarget.clientWidth || 1;
    setCrop(move(size, crop, (e.clientX - drag.current.x) / frame, (e.clientY - drag.current.y) / frame));
    drag.current = { x: e.clientX, y: e.clientY };
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (!size) return;
    const by: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    if (by[e.key]) { e.preventDefault(); setCrop(move(size, crop, ...by[e.key])); }
    else if (e.key === "+" || e.key === "=") setCrop(zoomTo(size, crop, crop.zoom + 0.2));
    else if (e.key === "-") setCrop(zoomTo(size, crop, crop.zoom - 0.2));
  }
  function save(dialog: Element | null) {
    if (!s || !img.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    const pen = canvas.getContext("2d");
    if (!pen) return setProblem("This browser cannot cut the picture.");
    // A white ground, because JPEG has no see-through parts.
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.drawImage(img.current, s.x, s.y, s.side, s.side, 0, 0, SIDE, SIDE);
    const no = onSave(canvas.toDataURL("image/jpeg", 0.85));
    setProblem(no);
    if (!no) { (dialog as HTMLDialogElement | null)?.close(); toast("Photo saved"); }
  }
  return (
    <Modal label="Your photo" onClose={onClose}>
      <div className="record photo-crop">
        <h1 className="form-title">Choose the square</h1>
        <p className="quiet">Drag the picture, or use the arrow keys. Colleagues see it as a circle.</p>
        <div className="crop-frame" tabIndex={0} role="group" aria-label="Picture. Move it with the arrow keys, zoom with plus and minus" onPointerDown={down} onPointerMove={pull} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={keys}>
          {src ? <img ref={img} src={src} alt="" draggable={false}
            style={size && s ? { width: `${(size.w / s.side) * 100}%`, left: `${(-s.x / s.side) * 100}%`, top: `${(-s.y / s.side) * 100}%` } : { visibility: "hidden" }}
            onLoad={(e) => { const p = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }; const no = tooSmall(p); if (no) refuse(no, e.currentTarget.closest("dialog")); else setSize(p); }}
            onError={(e) => refuse("This file could not be read as a picture.", e.currentTarget.closest("dialog"))} /> : null}
        </div>
        <label className="field crop-zoom"><span>Zoom</span><input type="range" min={1} max={top} step={0.01} value={crop.zoom} disabled={!size || top === 1} onChange={(e) => size && setCrop(zoomTo(size, crop, Number(e.target.value)))} /></label>
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <div className="form-actions"><button type="button" className="button button-primary" disabled={!size} onClick={(e) => save(e.currentTarget.closest("dialog"))}>Save photo</button></div>
      </div>
    </Modal>
  );
}
