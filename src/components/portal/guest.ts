"use client";

import { usePortal } from "@/data/portal-store";
import { useWorkspace } from "../workspace";

/** The outside person whose portal is shown, and everybody with the chosen role. */
export function useGuest() {
  const { roleId, guestId } = useWorkspace();
  const { contacts, accesses } = usePortal();
  const guests = contacts.filter((c) => accesses.some((a) => a.contactId === c.id && a.role === roleId && !a.ended));
  const guest = guests.find((c) => c.id === guestId) ?? guests[0];
  return { guest, guests };
}
