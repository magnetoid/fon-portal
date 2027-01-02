"use client";

import { useRouter } from "next/navigation";
import { episodeChoices, isStaff, mayOpen, ROLES } from "@/data/dashboard";
import { useSetup } from "@/data/setup-store";
import { Crumbs } from "./crumbs";
import { Select } from "./select";
import { Account } from "./account";
import { SearchDialog } from "./search-dialog";
import { useGuest } from "./portal/guest";
import { useWorkspace } from "./workspace";

export function TopBar() {
  const { mayPreview, episodeId, setEpisodeId, roleId, setRoleId, setGuestId } = useWorkspace();
  const router = useRouter();
  const staff = isStaff(roleId);
  const { episodes } = useSetup();
  const choices = episodeChoices(episodes), picked = choices.find((e) => e.id === episodeId)?.label;
  const options = (inside: boolean) => ROLES.filter((r) => r.staff === inside).map((r) => <option key={r.id} value={r.id}>{r.label}</option>);

  return (
    <header className="top-bar">
      <Crumbs may={(path) => mayOpen(roleId, path)} first={staff || !mayPreview ? (
        <span className="crumb crumb-whole crumb-episode">
          <span className="crumb-name" title={picked} aria-hidden="true">{picked}</span>
          <Select className="crumb-pick" aria-label="Episode" value={episodeId} onChange={(e) => setEpisodeId(e.target.value)}>
            {choices.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </Select>
        </span>
      ) : null} />
      <div className="top-tools">
      {staff ? <SearchDialog /> : mayPreview ? <GuestPicker /> : null}
      {mayPreview ? <Select className="role-picker" aria-label="Preview as role" value={roleId} onChange={(e) => {
        const next = e.target.value;
        setRoleId(next);
        setGuestId("");
        if (!isStaff(next)) router.push("/portal");
        else if (!staff) router.push("/");
      }}>
        {options(true)}
        <optgroup label="Outside FoN">{options(false)}</optgroup>
      </Select> : null}
      <Account />
      </div>
    </header>
  );
}

/** Login decides this later. Until then staff choose whose portal they look at. */
function GuestPicker() {
  const { setGuestId } = useWorkspace();
  const router = useRouter();
  const { guest, guests } = useGuest();
  return (
    <label className="episode-picker guest-picker">
      <span>Preview as</span>
      <Select value={guest?.id ?? ""} onChange={(e) => { setGuestId(e.target.value); router.push("/portal"); }}>
        {guests.length ? guests.map((c) => <option key={c.id} value={c.id}>{c.name}</option>) : <option value="">Nobody has access</option>}
      </Select>
    </label>
  );
}
