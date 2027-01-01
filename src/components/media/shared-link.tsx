"use client";

import { useCallback, useEffect, useState } from "react";
import type { GuideView } from "@/data/creative";
import type { SentInput } from "@/data/media";
import { kindOfFile } from "@/data/package";
import type { LinkPage } from "@/lib/links";
import { dateText } from "../purchases/parts";
import { Logo } from "../logo";
import { GuideOutside } from "../creative/guide-text";
import { PageOutside, PrintPage } from "../shared/page-share";
import { PrintButton } from "../print-button";
import { PackageModal } from "./package";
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
    <main className={page?.kind === "page" ? "reader" : "reader wide"} id="content" aria-busy={!page && !problem}>
      <header><Logo />{page?.kind === "page" ? <PrintPage /> : null}</header>
      {page?.kind === "guide" ? <GuideFor seen={page.view} /> : page?.kind === "page" ? <PageOutside seen={page.view} /> : page ? <article><h1>{page.view.title}</h1>
        {thanks ? <p role="status" className="save-bar"><b>{thanks}</b></p> : null}
        {page.kind === "share" ? <ShareFiles seen={page.view} /> : <RequestForm key={key} seen={page.view} linkKey={key} send={send} />}
      </article> : problem ? <article><h1>This page is not open</h1><p>{problem}</p><button type="button" className="button" onClick={() => void load()}>Try again</button></article> : null}
      {page && page.kind !== "intake" && page.kind !== "page" && page.view.until ? <footer>Open until {dateText(page.view.until)}</footer> : null}
    </main>
  );
}

/** An issued guide, with a copy for paper and its files. */
function GuideFor({ seen }: { seen: GuideView }) {
  const [packing, setPacking] = useState(false);
  const tag = seen.files.map((f) => /^\/shared\/files\/([0-9a-f]{16})\//.exec(f.link)?.[1]).find(Boolean), about = `${seen.title}, version ${seen.n}`;
  return (
    <GuideOutside seen={seen} id="shared-guide">
      <p className="inline-actions wrap"><PrintButton about={about} target="shared-guide" className="button button-primary" />{tag ? <button type="button" className="button" onClick={() => setPacking(true)}>Download the guide and its files</button> : null}</p>
      {packing ? <PackageModal title={about} items={seen.files.map((f) => ({ kind: kindOfFile(f) }))} from={`/shared/files/${tag}/package`} onClose={() => setPacking(false)} /> : null}
    </GuideOutside>
  );
}
