/** An invented list, only where sign-in is off. It adds nothing. */
import { checkImport, marks, type Here, type ImportInput, type Values, type WaitingImport } from "./imports";

const here = (id: string, values: Values): Here => ({ id, version: 1, values, ...marks("supplier", values), locked: "" });
const row = (n: number, values: Values) => ({ key: `S-${n}`, where: `Row ${n + 1}`, values });
const input: ImportInput = { kind: "supplier", scope: "company", source: "Sample supplier list.xlsx, Suppliers", rows: [
  row(1, { name: "Example Lights", category: "Sound and light", city: "Example Town" }), row(2, { name: "Example Fences", category: "Security", city: "Example Town" }),
  row(3, { name: "Example Stages Ltd", category: "Staging" }), row(4, { name: "Example Signs", category: "Signs" }), row(5, { name: "Example Tents", category: "Staging", city: "Example Town" }),
] };
const was = { name: "Example Fences", category: "Other", city: "Example Town" };
export const sampleImport = (): WaitingImport => ({
  id: "sample", kind: input.kind, scope: input.scope, source: input.source, agent: "Sample agent", madeAt: "2026-12-28T09:30:00.000Z", seen: "",
  rows: checkImport(input, [here("s1", was), here("s2", { name: "Example Stages", category: "Staging", city: "" })], [{ key: "S-2", recordId: "s1", values: was }], []),
});
