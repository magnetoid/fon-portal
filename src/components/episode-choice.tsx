"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useAccess } from "@/data/settings-store";
import { useSetup } from "@/data/setup-store";
import { SelectField } from "./work/fields";
import { useWorkspace } from "./workspace";

/** One episode at a time. Without a function every active episode is open, and each part of the screen checks its own rights. A link decides first, then the top bar, and otherwise the screen asks. */
export function useOneEpisode(fn = "") {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const { episodes } = useSetup();
  const asked = useSearchParams().get("episode");
  const [chosen, setChosen] = useState("");
  const open = episodes.filter((e) => e.status === "active" && (!fn || may(fn, e.id, "read")));
  const inBar = open.find((e) => e.id === episodeId);
  const episode = open.find((e) => e.id === chosen) ?? open.find((e) => e.id === asked) ?? inBar ?? open.find((e) => !e.illustrative) ?? open[0];
  const scope = episode?.id ?? "";
  return {
    episode, scope, can: (right: Parameters<typeof may>[2]) => !!scope && may(fn, scope, right),
    picker: open.length > 1 && (!inBar || inBar.id !== scope) ? <div className="view-options"><SelectField label="Episode" value={scope} options={open.map((e) => ({ id: e.id, label: `${e.code} ${e.name}` }))} onChange={setChosen} /></div> : null,
  };
}
