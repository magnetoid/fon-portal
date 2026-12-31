/** Calendar entries as a file for Google, Apple or Outlook. The same record always gets the same UID, so a newer file changes the old entry. */
import { momentOf } from "./hiring";
import { addDays } from "./work";

export type FileEntry = { id: string; kind: string; title: string; date: string; /** Local times such as 2027-03-12T18:00. Without them it is a whole day. */ time?: { start: string; end: string; zone: string }; place: string; href: string };

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
const day = (date: string) => date.replaceAll("-", "");
const safe = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Lines may have 75 bytes. A letter is never cut in two. */
function fold(line: string): string {
  const parts: string[] = [];
  let now = "", size = 0;
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length;
    if (size + bytes > 74) { parts.push(now); now = ""; size = 0; }
    now += letter; size += bytes;
  }
  return [...parts, now].join("\r\n ");
}
export function calendarFile(entries: FileEntry[], origin: string, now: number): string {
  const lines = entries.flatMap((e) => [
    "BEGIN:VEVENT", `UID:${e.kind}-${e.id.replace(/[^\w-]/g, "-")}@fon-portal`, `DTSTAMP:${stamp(now)}`, `LAST-MODIFIED:${stamp(now)}`,
    // Grows with time, so a calendar knows which of two files is newer.
    `SEQUENCE:${Math.max(0, Math.floor((now - Date.UTC(2026, 0, 1)) / 1000))}`,
    ...(e.time ? [`DTSTART:${stamp(momentOf(e.time.start, e.time.zone))}`, `DTEND:${stamp(Math.max(momentOf(e.time.end, e.time.zone), momentOf(e.time.start, e.time.zone)))}`]
      : [`DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`, "TRANSP:TRANSPARENT"]),
    `SUMMARY:${safe(e.title)}`, `DESCRIPTION:${safe([e.place, e.time ? `Local time ${e.time.start.slice(11)}, ${e.time.zone}` : "", `${origin}${e.href}`].filter(Boolean).join("\n"))}`, `URL:${origin}${e.href}`, "END:VEVENT",
  ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FoN Portal//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:FoN Portal", ...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
