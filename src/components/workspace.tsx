"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type Workspace = {
  episodeId: string;
  setEpisodeId: (id: string) => void;
  roleId: string;
  setRoleId: (id: string) => void;
};

const WorkspaceContext = createContext<Workspace | null>(null);

/** Holds the episode and role picked in the top bar. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [episodeId, setEpisodeId] = useState("all");
  const [roleId, setRoleId] = useState("full");
  return <WorkspaceContext value={{ episodeId, setEpisodeId, roleId, setRoleId }}>{children}</WorkspaceContext>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}
