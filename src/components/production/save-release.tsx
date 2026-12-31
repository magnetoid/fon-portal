"use client";

import { cuePack, releaseFile, type Release } from "@/data/production";
import { useArtists } from "@/data/artists-store";
import { downloadFile } from "@/data/csv";
import { useAccess } from "@/data/settings-store";
import { useWorkspace } from "../workspace";

/** The file has the visual cues as well, for people who may see them. */
export function SaveRelease({ r, episode }: { r: Release; episode: string }) {
  const may = useAccess(useWorkspace().roleId), artists = useArtists();
  const cues = may("Visual production / LIVUALS", r.scope, "read") ? cuePack(artists, r.items) : [];
  return <button type="button" className="text-button" onClick={() => downloadFile(`${episode} timetable ${r.n}`, "html", "text/html", releaseFile(r, episode, cues))}>Save version {r.n} for use without a network</button>;
}
