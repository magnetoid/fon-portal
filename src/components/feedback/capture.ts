"use client";

import { MAX_PICTURE } from "@/data/shared-feedback";
import { pageAsSvg } from "./page-picture";

const WIDEST = 1600;
async function toJpeg(from: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  // A long or busy page gets less sharp first, and then smaller, so that it still fits.
  for (const size of [1, 0.8, 0.6, 0.45]) {
    const scale = Math.min(1, WIDEST / w) * size;
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(from, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.6, 0.45]) {
      const b = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (!b) break;
      if (b.size <= MAX_PICTURE) return b;
    }
  }
  throw new Error("No picture.");
}

/** The whole page, from top to bottom. Nobody is asked anything. Null when this browser cannot draw it. */
export async function picturePage(): Promise<Blob | null> {
  const draw = async () => {
    const { svg, w, h } = await pageAsSvg();
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    return toJpeg(img, w, h);
  };
  return Promise.race([draw().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 15_000))]);
}
/** A picture the person already has, as a new smaller file without its hidden details. */
export async function readPicture(file: File): Promise<Blob | null> {
  try { const p = await createImageBitmap(file); return await toJpeg(p, p.width, p.height); } catch { return null; }
}
