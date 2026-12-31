import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Select } from "@/components/select";
import { SelectField } from "@/components/work/fields";

afterEach(cleanup);
const CITIES = ["Lisbon", "São Paulo", "New York", "Novi Sad"].map((label, i) => ({ id: `c${i}`, label }));
const sent = vi.fn();
function Form({ off = false }: { off?: boolean }) {
  const [v, set] = useState("c0");
  return <form onSubmit={(e) => { e.preventDefault(); sent(); }}><fieldset disabled={off}><SelectField label="City" value={v} options={CITIES} empty="None" onChange={set} /></fieldset><output>{v}</output><button>Save</button></form>;
}
const field = () => screen.getByLabelText<HTMLSelectElement>("City", { selector: "select" }), names = () => within(screen.getByRole("listbox")).queryAllByRole("option").map((o) => o.textContent);
const saved = () => document.querySelector("output")!.textContent;

it("opens on a click, finds a name without accents, and saves the choice", async () => {
  render(<Form />);
  await userEvent.click(field());
  const search = screen.getByRole("combobox", { name: "Search City" });
  expect([document.activeElement === search, names()]).toEqual([true, ["None", "Lisbon", "São Paulo", "New York", "Novi Sad"]]);
  await userEvent.type(search, "sao");
  expect(names()).toEqual(["São Paulo"]);
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option"));
  expect([screen.queryByRole("listbox"), field().value, saved(), document.activeElement === field()]).toEqual([null, "c1", "c1", true]);
  await userEvent.click(field());
  await userEvent.type(screen.getByRole("combobox", { name: "Search City" }), "zzz{Enter}");
  expect([screen.getByText("Nothing found") !== null, saved()]).toEqual([true, "c1"]);
});

it("works with the keyboard alone, and sends no form by mistake", async () => {
  render(<Form />);
  field().focus();
  await userEvent.keyboard("n");
  expect(names()).toEqual(["None", "Lisbon", "New York", "Novi Sad"].filter((x) => /n/i.test(x)));
  await userEvent.keyboard("ov{Enter}");
  expect([saved(), sent.mock.calls.length, document.activeElement === field()]).toEqual(["c3", 0, true]);
  // From the last one down is the first one, which is empty here.
  await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
  expect(saved()).toBe("");
  await userEvent.keyboard("{Enter}{ArrowDown}{Tab}");
  expect([screen.queryByRole("listbox"), document.activeElement?.textContent, saved()]).toEqual([null, "Save", ""]);
});

it("closes with Escape or a click elsewhere, without closing the window around it", async () => {
  const outer = vi.fn();
  render(<div onKeyDown={outer}><Form /></div>);
  await userEvent.click(field());
  outer.mockClear();
  await userEvent.keyboard("{Escape}");
  expect([screen.queryByRole("listbox"), outer.mock.calls.length, saved()]).toEqual([null, 0, "c0"]);
  await userEvent.click(field());
  await userEvent.click(field());
  expect(screen.queryByRole("listbox")).toBeNull();
  await userEvent.click(field());
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("listbox")).toBeNull();
});

it("stays shut when it is switched off, and shows groups and choices that cannot be taken", async () => {
  render(<Form off />);
  fireEvent.click(field());
  expect(screen.queryByRole("listbox")).toBeNull();
  cleanup();
  const change = vi.fn();
  render(<dialog open><Select aria-label="Role" defaultValue="a" onChange={change}><option value="a">Owner</option><optgroup label="Outside"><option value="b">Artist</option><option value="c" disabled>Agent</option></optgroup></Select></dialog>);
  await userEvent.click(screen.getByLabelText("Role"));
  // Inside the window, or nobody could reach it.
  expect([screen.getByRole("listbox").closest("dialog") !== null, screen.getByText("Outside").tagName]).toEqual([true, "SMALL"]);
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Agent" }));
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Artist" }));
  expect(change).toHaveBeenCalledTimes(1);
});
