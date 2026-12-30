"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { rememberEpisode } from "@/data/last-opened-store";

type Workspace = {
  episodeId: string;
  setEpisodeId: (id: string) => void;
  roleId: string;
  setRoleId: (id: string) => void;
  /** The outside person whose portal is shown. Empty means the first one with the chosen role. */
  guestId: string;
  setGuestId: (id: string) => void;
};

const WorkspaceContext = createContext<Workspace | null>(null);

/** Holds the episode and role picked in the top bar. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [episodeId, pickEpisode] = useState("all");
  const setEpisodeId = (id: string) => { pickEpisode(id); rememberEpisode(id); };
  const [roleId, setRoleId] = useState("full");
  const [guestId, setGuestId] = useState("");
  return <WorkspaceContext value={{ episodeId, setEpisodeId, roleId, setRoleId, guestId, setGuestId }}>{children}</WorkspaceContext>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}
