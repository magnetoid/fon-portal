"use client";

import { createContext, Fragment, useContext, useState, type ReactNode } from "react";
import { episodeChoices } from "@/data/dashboard";
import { pickEpisode, usePickedEpisode } from "@/data/last-opened-store";
import { maySee, ownRole, type Me } from "@/data/me";
import { useSetup } from "@/data/setup-store";
import { useSignIn } from "./signed-in";

type Workspace = {
  /** Who is signed in. Empty where sign-in is off. */
  me: Me | null;
  /** Only administrators look at the portal as somebody else. Everybody else has the role they were given. */
  mayPreview: boolean;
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

/** Holds the person, and the episode and role picked in the top bar. The screens start again when another person signs in. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const me = useSignIn();
  const mayPreview = !me || me.isAdmin;
  const picked = usePickedEpisode();
  const { episodes } = useSetup();
  // An event that was archived or removed in the meantime cannot stay picked.
  const episodeId = episodeChoices(episodes).some((e) => e.id === picked) && (picked === "all" || maySee(picked === "global" ? "company" : picked)) ? picked : "all";
  const [preview, setRoleId] = useState("full");
  const roleId = mayPreview ? preview : ownRole(me, episodeId);
  const [guestId, setGuestId] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  return <WorkspaceContext value={{ me, mayPreview, episodeId, setEpisodeId: pickEpisode, roleId, setRoleId, guestId, setGuestId, assistantOpen, setAssistantOpen }}><Fragment key={me?.id ?? ""}>{children}</Fragment></WorkspaceContext>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}
