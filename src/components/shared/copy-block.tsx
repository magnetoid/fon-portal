import { linkCaption } from "@/data/embed";
import { assetById, versionOf, type Media } from "@/data/media";
import type { Block } from "@/data/shared";
import { safeLink } from "@/data/work";

/** One part of a page as plain text, for paper and for earlier versions. Files have a caption instead of a picture. */
export function CopyBlock({ b, m }: { b: Block; m: Media }) {
  const url = safeLink(b.url ?? "");
  if (b.type === "heading") return <h2>{b.text}</h2>;
  if (b.type === "divider") return <hr />;
  if (b.type === "table") return <table><tbody>{b.rows?.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table>;
  if (b.assetId) return <p>{b.text} ({assetById(m, b.assetId)?.name ?? "File"}, version {versionOf(m, { assetId: b.assetId, pin: b.pin ?? null })?.n ?? "none"})</p>;
  if (b.type === "link") return <p>{linkCaption(b.url ?? "", b.text)}</p>;
  if (b.type === "image") return <p>{b.text} {url ? `(${url})` : ""}</p>;
  return <p>{b.type === "bullet" ? "• " : b.type === "todo" ? (b.done ? "☑ " : "☐ ") : ""}{b.text}</p>;
}
