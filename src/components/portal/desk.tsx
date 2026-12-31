"use client";

import { createContext, useContext } from "react";
import type { Draft } from "@/data/portal";
import type { Do } from "@/data/portal-actions";
import { doHere, keepHere } from "@/data/portal-desk";

/** Where an answer goes: into the records of this browser, or through the server for somebody who is really outside. */
export type Desk = { send: Do; /** A half-written application. */ keep: (draft: Draft) => void };
const DeskContext = createContext<Desk>({ send: doHere, keep: keepHere });
export const DeskProvider = DeskContext.Provider;
export const useDesk = () => useContext(DeskContext);

/** For staff who open the portal of a real person. */
const ONLY_THEM = "You are looking at this portal as staff. Only the person outside can answer here.";
export const LOOK_ONLY: Desk = { send: () => ONLY_THEM, keep: () => {} };
