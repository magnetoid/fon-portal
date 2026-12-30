"use client";

import Link from "next/link";
import { assetById } from "@/data/media";
import { assetHref, useMediaData } from "../media/parts";

/** A file from the library beside a message. Its name shows only to people who may open it. */
export function FileChip({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const { m, may } = useMediaData();
  const a = assetById(m, id);
  const open = !!a && (a.scope === "company" || may(a.scope, "read"));
  return (
    <span>
      {open ? <Link className="attached" href={assetHref(id)}>File: {a.name}</Link> : <span className="quiet">The attached file is not available.</span>}
      {onRemove ? <button type="button" className="text-button" aria-label={`Take off ${open ? a.name : "file"}`} onClick={onRemove}>Take off</button> : null}
    </span>
  );
}
