/** Invented files, only where sign-in is off. They open nowhere. */
import { DOC, SHEET, type GooglePlace, type GooglePreview } from "./connections";

const at = "2026-12-28T09:30:00.000Z";
const file = (id: string, name: string, mime: string, path: string) => ({ id, name, mime, path, modified: at, link: "" });
export const SAMPLE_PLACES: GooglePlace[] = [{
  id: "sample-folder", scope: "company", audience: "staff", name: "Sample folder", more: false, triedAt: at, listedAt: at, problem: "",
  files: [file("sample-doc", "Sample stage notes", DOC, "Production"), file("sample-sheet", "Sample supplier list", SHEET, "Production"), file("sample-pdf", "Sample site plan.pdf", "application/pdf", "Production / Site"), file("sample-photo", "Sample photo.jpg", "image/jpeg", "Photos")],
}];
export const samplePreview = (id: string): GooglePreview => id === "sample-sheet"
  ? { kind: "rows", sheets: ["Suppliers"], sheet: "Suppliers", rows: [["Company", "Work", "State"], ["Example Lights", "Lighting", "Asked"], ["Example Fences", "Barriers", "Agreed"]], cut: false }
  : { kind: "text", text: "Sample stage notes\n\nThe main stage opens at 18:00.\nSoundcheck ends one hour before.", cut: false };
