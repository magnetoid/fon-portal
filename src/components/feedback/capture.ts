"use client";

import { MAX_PICTURE } from "@/data/shared-feedback";

const WIDEST = 1600;
async function toJpeg(from: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, WIDEST / w), canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(from, 0, 0, canvas.width, canvas.height);
  // A busy screen gets a little less sharp, so that it still fits.
  for (const quality of [0.82, 0.6, 0.4, 0.2]) {
    const b = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (!b) break;
    if (b.size <= MAX_PICTURE) return b;
  }
  throw new Error("No picture.");
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const canCapture = () => !!navigator.mediaDevices?.getDisplayMedia;
/** One picture of the tab. The browser asks first, and sharing stops at once. Null when the person says no. */
export async function takePicture(): Promise<Blob | null> {
  let stream: MediaStream | undefined;
  try {
    // Chrome offers this tab first. Other browsers ignore the wish and let the person choose.
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions);
    const video = Object.assign(document.createElement("video"), { srcObject: stream, muted: true });
    await video.play();
    // The browser's own question needs a moment to leave the screen.
    await wait(400);
    return await toJpeg(video, video.videoWidth, video.videoHeight);
  } catch {
    return null;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}
/** A picture the person already has, as a new smaller file without its hidden details. */
export async function readPicture(file: File): Promise<Blob | null> {
  try { const p = await createImageBitmap(file); return await toJpeg(p, p.width, p.height); } catch { return null; }
}
