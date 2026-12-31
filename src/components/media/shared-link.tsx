"use client";

import { useCallback, useEffect, useState } from "react";
import type { SentInput } from "@/data/media";
import type { LinkPage } from "@/lib/links";
import { dateText } from "../purchases/parts";
import { Logo } from "../logo";
import { RequestForm, ShareFiles } from "./link-views";

const DOWN = "This page does not answer right now. Check your connection and try again.";
async function ask(body: object): Promise<{ page?: LinkPage; problem: string }> {
  try {
    const r = await fetch("/api/shared", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const x = await r.json() as LinkPage & { error?: string };
    return r.ok ? { page: x, problem: "" } : { problem: x.error ?? DOWN };
  } catch { return { problem: DOWN }; }
}
/** For somebody without an account. What stands after the # is the secret: it never reaches a server by itself, and it stays there so that the page can be opened again. */
export function SharedLink() {
  const [key, setKey] = useState("");
  const [page, setPage] = useState<LinkPage | null>(null);
  const [problem, setProblem] = useState("");
  const [thanks, setThanks] = useState("");
  const load = useCallback(async () => {
    const now = location.hash.slice(1), x = await ask({ key: now });
    setKey(now); setPage(x.page ?? null); setProblem(x.problem);
  }, []);
  useEffect(() => { void load(); addEventListener("hashchange", load); return () => removeEventListener("hashchange", load); }, [load]);
  async function send(input: SentInput) {
    setThanks("");
    const x = await ask({ key, send: input });
    if (x.page) setPage(x.page);
    if (x.page?.kind === "intake") setThanks(`Thank you. Your receipt is ${x.page.view.receipts.at(-1)!.code}. ${x.page.view.contact} looks at the files next, and this page shows the answer.`);
    return x.problem;
  }
  return (
    <main className="reader wide" id="content" aria-busy={!page && !problem}>
      <header><Logo /></header>
      {page ? <article><h1>{page.view.title}</h1>
        {thanks ? <p role="status" className="save-bar"><b>{thanks}</b></p> : null}
        {page.kind === "share" ? <ShareFiles seen={page.view} /> : <RequestForm key={key} seen={page.view} linkKey={key} send={send} />}
      </article> : problem ? <article><h1>This page is not open</h1><p>{problem}</p><button type="button" className="button" onClick={() => void load()}>Try again</button></article> : null}
      {page?.kind === "share" && page.view.until ? <footer>Open until {dateText(page.view.until)}</footer> : null}
    </main>
  );
}
