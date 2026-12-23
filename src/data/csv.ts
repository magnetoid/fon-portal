/** Rows as a spreadsheet file. A leading quote stops a spreadsheet from running a name as a formula. */
const cell = (v: string | number) => (typeof v === "number" ? String(v) : `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`);
export const toCsv = (rows: (string | number)[][]) => rows.map((row) => row.map(cell).join(",")).join("\r\n");

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: `${name.replace(/[^\w]+/g, "-") || "file"}.csv` }).click();
  URL.revokeObjectURL(url);
}
