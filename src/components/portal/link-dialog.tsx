"use client";

import type { Access } from "@/data/portal";
import { When } from "../cases/parts";
import { LinkOnce } from "../link-once";

type Made = { purpose: "invitation" | "password"; until: string; key: string };
/** A personal link for somebody outside. */
export const LinkDialog = ({ access, name, onClose }: { access: Access; name: string; onClose: () => void }) => (
  <LinkOnce<Made> title={`Link for ${name}`} label="Personal link" ask={["/api/portal/link", { access: access.id }]} page="/welcome" onClose={onClose}
    intro={<>{access.activated ? "This link sets a new password. It works once, for one day. The old password ends when they use it." : "This link opens the invitation. It works once, and only together with their email address."} A link you made for them before stops working.</>}
    after={(made) => <>Send it to {name} yourself. It works until <When at={made.until} />, and you will not see it again here.</>} />
);
