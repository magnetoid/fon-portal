import type { Guide, GuideFile, GuideView } from "@/data/creative";
import { kindOfFile } from "@/data/package";
import { When } from "../cases/parts";
import { Thumb } from "../media/parts";
import { dateText, FileLink } from "../purchases/parts";

/** The issued version as it went out, with its own text and files. Nothing here follows the page. Staff and people outside get the same drawing. */
export function GuideText({ g, episode, id, outside }: { g: Pick<Guide, "title" | "n" | "at" | "blocks" | "files" | "print">; episode: string; id: string; /** What a file is for somebody outside: a download, or a reason. */ outside?: (f: GuideFile) => React.ReactNode }) {
  return (
    <article className="record guide-copy" id={id}>
      <h1>{g.title}</h1>
      <p className="quiet">{episode} · version {g.n} · <When at={g.at} /></p>
      {g.blocks.map((b) => {
        const f = b.assetId ? g.files.find((x) => x.assetId === b.assetId && x.n === b.pin) : undefined;
        if (b.type === "heading") return <h2 key={b.id}>{b.text}</h2>;
        if (b.type === "divider") return <hr key={b.id} />;
        if (b.type === "table") return <div key={b.id} className="table-scroll" tabIndex={0} role="region" aria-label="Table"><table className="work-table"><tbody>{(b.rows ?? []).map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table></div>;
        if (b.type === "image" || b.type === "link") { const link = f?.link ?? b.url ?? ""; return <figure key={b.id}>{b.type === "image" || f?.preview ? <Thumb kind={f ? kindOfFile(f) : "image"} src={f ? f.preview : link} /> : null}<figcaption>{link ? <FileLink link={link}>{b.text || f?.name || link}</FileLink> : b.text || f?.name}</figcaption></figure>; }
        return <p key={b.id} style={{ whiteSpace: "pre-wrap" }}>{b.type === "bullet" ? "• " : b.type === "todo" ? "☐ " : ""}{b.text}</p>;
      })}
      {g.files.length ? <><h2>Files</h2><div className="table-scroll" tabIndex={0} role="region" aria-label="Files"><table className="work-table"><thead><tr><th scope="col">File</th><th scope="col">Version</th><th scope="col">File name</th>{outside ? <th scope="col">Original</th> : null}</tr></thead><tbody>{g.files.map((f, i) => <tr key={i}><td>{f.name}</td><td>{f.n}</td><td>{f.filename}</td>{outside ? <td>{outside(f)}</td> : null}</tr>)}</tbody></table></div></> : null}
      <p className="quiet">Check number {g.print}</p>
    </article>
  );
}
/** What somebody outside reads. Staff see exactly this before they send the address. */
export function GuideOutside({ seen, id, children }: { seen: GuideView; id: string; /** Buttons above the text. */ children?: React.ReactNode }) {
  const original = (f: GuideFile) => {
    const { why, link } = seen.files.find((x) => x === f)!;
    if (why) return why;
    if (!link) return "Ask FoN for it.";
    return link.startsWith("/") ? <a href={`${link}?save`}>Download<span className="sr-only"> {f.name}</span></a> : <FileLink link={link}>Open<span className="sr-only"> {f.name}</span></FileLink>;
  };
  return (
    <>
      {seen.newer ? <p role="note" className="returned">There is a newer version of this guide: version {seen.newer.n}, from {dateText(seen.newer.at.slice(0, 10))}. Ask the person who sent you this link for it.</p> : null}
      {children}
      <GuideText g={seen} episode={seen.episode} id={id} outside={original} />
    </>
  );
}
