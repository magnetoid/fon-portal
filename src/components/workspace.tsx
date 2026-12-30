"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { episodeChoices } from "@/data/dashboard";
import { pickEpisode, usePickedEpisode } from "@/data/last-opened-store";
import { useSetup } from "@/data/setup-store";

type Workspace = {
  episodeId: string;
  setEpisodeId: (id: string) => void;
  roleId: string;
  setRoleId: (id: string) => void;
  /** The outside person whose portal is shown. Empty means the first one with the chosen role. */
  guestId: string;
  setGuestId: (id: string) => void;
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
};

const WorkspaceContext = createContext<Workspace | null>(null);

/** Holds the episode and role picked in the top bar. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const picked = usePickedEpisode();
  const { episodes } = useSetup();
  // An event that was archived or removed in the meantime cannot stay picked.
  const episodeId = episodeChoices(episodes).some((e) => e.id === picked) ? picked : "all";
  const [roleId, setRoleId] = useState("full");
  const [guestId, setGuestId] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  return <WorkspaceContext value={{ episodeId, setEpisodeId: pickEpisode, roleId, setRoleId, guestId, setGuestId, assistantOpen, setAssistantOpen }}>{children}</WorkspaceContext>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}
