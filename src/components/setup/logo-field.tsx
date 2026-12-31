"use client";

import { useRef, useState } from "react";
import { fileProblem, TYPES } from "@/data/photo";

/** The most a kept logo may measure and weigh. Every document carries its own copy. */
const WIDE = 480, HIGH = 200, HEAVY = 150_000;

/** Draws the picture again, small and without anything else that was in the file. */
async function small(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, WIDE / img.naturalWidth, HIGH / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    // PNG keeps a see-through ground.
    return canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

export function LogoField({ logo = "", onChange }: { logo?: string; onChange: (logo: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const no = fileProblem(file);
    if (no) return setProblem(no);
    const made = await small(file).catch(() => "");
    if (!made) return setProblem("This file could not be read as a picture.");
    if (made.length > HEAVY) return setProblem("This logo has too much detail. Use a simpler one with few colours.");
    setProblem("");
    onChange(made);
  }
  return (
    <div className="logo-field">
      {logo ? <img src={logo} alt="The logo now" /> : <span className="quiet">No logo yet.</span>}
      <button type="button" className="button button-small" onClick={() => input.current?.click()}>{logo ? "Change the logo" : "Add a logo"}</button>
      {logo ? <button type="button" className="text-button" onClick={() => onChange("")}>Remove the logo</button> : null}
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Logo file" accept={TYPES.join(",")} onChange={(e) => void choose(e.target.files?.[0])} />
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
    </div>
  );
}
