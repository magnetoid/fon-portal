/**
 * A profile photo: which files are accepted, which square of the picture is kept, and how it is stored.
 * The kept picture is a small new JPEG, so nothing else from the file (place, camera, date) comes along.
 */
import type { People, PeopleResult } from "./people";

export const TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_FILE = 20 * 1024 * 1024;
/** Side of the kept picture, and the least the chosen square may have. */
export const SIDE = 256;
export const LEAST = 128;
export const MAX_ZOOM = 4;
const PREFIX = "data:image/jpeg;base64,";
const MAX_KEPT = 200_000;

export function fileProblem(file: { type: string; size: number }): string {
  if (!TYPES.includes(file.type)) return "Choose a JPEG, PNG or WebP picture.";
  return file.size > MAX_FILE ? "This file is larger than 20 MB. Choose a smaller one." : "";
}
export type Size = { w: number; h: number };
export const tooSmall = (p: Size) => (Math.min(p.w, p.h) < LEAST ? `This picture is too small. It needs at least ${LEAST} pixels each way.` : "");
/** Zooming stops before the kept square would have to be stretched. */
export const maxZoom = (p: Size) => Math.max(1, Math.min(MAX_ZOOM, Math.min(p.w, p.h) / LEAST));

/** `zoom` 1 shows the largest square that fits. `cx` and `cy` are the middle of the square, from 0 to 1. */
export type Crop = { zoom: number; cx: number; cy: number };
export const START: Crop = { zoom: 1, cx: 0.5, cy: 0.5 };
const within = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
/** The square of the picture that is kept, in its own pixels. It never leaves the picture. */
export function squareOf(p: Size, c: Crop) {
  const side = Math.min(p.w, p.h) / within(c.zoom, 1, maxZoom(p));
  return { side, x: within(c.cx * p.w - side / 2, 0, p.w - side), y: within(c.cy * p.h - side / 2, 0, p.h - side) };
}
/** The same crop with its middle moved back inside, so the next move starts from what is on screen. */
export function settle(p: Size, c: Crop): Crop {
  const zoom = within(c.zoom, 1, maxZoom(p));
  const s = squareOf(p, { ...c, zoom });
  return { zoom, cx: (s.x + s.side / 2) / p.w, cy: (s.y + s.side / 2) / p.h };
}
/** Moves the picture under the frame by a distance measured in frame widths. */
export function move(p: Size, c: Crop, dx: number, dy: number): Crop {
  const { side } = squareOf(p, c);
  return settle(p, { ...c, cx: c.cx - (dx * side) / p.w, cy: c.cy - (dy * side) / p.h });
}
export const zoomTo = (p: Size, c: Crop, zoom: number) => settle(p, { ...c, zoom });

export function setPhoto(people: People, id: string, photo: string): PeopleResult {
  if (!photo.startsWith(PREFIX) || photo.length > MAX_KEPT) return "The picture could not be saved. Try another one.";
  return people.map((p) => (p.id === id ? { ...p, photo } : p));
}
export function removePhoto(people: People, id: string): PeopleResult {
  if (!people.find((p) => p.id === id)?.photo) return "There is no photo to remove.";
  return people.map((p) => { if (p.id !== id) return p; const { photo: _gone, ...rest } = p; return rest; });
}
