/** Rows as a spreadsheet file. A leading quote stops a spreadsheet from running a name as a formula. */
const cell = (v: string | number) => (typeof v === "number" ? String(v) : `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`);
export const toCsv = (rows: (string | number)[][]) => rows.map((row) => row.map(cell).join(",")).join("\r\n");

/** The mark at the start tells a spreadsheet that the text is UTF-8. Calendars do not expect it. */
export function downloadFile(name: string, extension: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob(extension === "ics" ? [content] : ["\ufeff", content], { type }));
  Object.assign(document.createElement("a"), { href: url, download: `${name.replace(/[^\w]+/g, "-") || "file"}.${extension}` }).click();
  URL.revokeObjectURL(url);
}
export const downloadCsv = (name: string, csv: string) => downloadFile(name, "csv", "text/csv", csv);
