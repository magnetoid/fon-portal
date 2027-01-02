import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Composer } from "@/components/assistant/composer";
import { resetAssistant } from "@/data/assistant-store";

it("sends what stands in the box, also right after the page appears", async () => {
  // Without act, React follows the store only a moment after the box is there, as in a browser.
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
  resetAssistant();
  const place = document.body.appendChild(document.createElement("div")), root = createRoot(place), sent: string[] = [];
  const shown = new Promise<HTMLTextAreaElement>((found) => new MutationObserver(() => { const box = place.querySelector("textarea"); if (box) found(box); }).observe(place, { childList: true, subtree: true }));
  root.render(<Composer id="t" label="Message" onSend={(text) => { sent.push(text); return ""; }} />);
  const box = await shown;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "What is late?");
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await new Promise((r) => setTimeout(r, 20));
  root.unmount(); place.remove();
  expect(sent).toEqual(["What is late?"]);
});
