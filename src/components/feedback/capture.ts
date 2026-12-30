"use client";

const WIDEST = 1600;
const toJpeg = (from: CanvasImageSource, w: number, h: number) => new Promise<Blob>((done, fail) => {
  const scale = Math.min(1, WIDEST / w), canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(from, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((b) => (b ? done(b) : fail(new Error("No picture."))), "image/jpeg", 0.82);
});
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
