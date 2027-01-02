"use client";

import { useRouter } from "next/navigation";
import { episodeChoices, isStaff, ROLES } from "@/data/dashboard";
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
  const options = (inside: boolean) => ROLES.filter((r) => r.staff === inside).map((r) => <option key={r.id} value={r.id}>{r.label}</option>);

  return (
    <header className="top-bar">
      <Crumbs />
      <div className="top-tools">
      {staff || !mayPreview ? <><label className="episode-picker">
        <span>Episode</span>
        <Select value={episodeId} onChange={(e) => setEpisodeId(e.target.value)}>
          {episodeChoices(episodes).map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </Select>
      </label>
      {staff ? <SearchDialog /> : null}</> : <GuestPicker />}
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
