"use client";

import { episodeChoices, ROLES } from "@/data/dashboard";
import { useSetup } from "@/data/setup-store";
import { SearchDialog } from "./search-dialog";
import { useWorkspace } from "./workspace";

export function TopBar() {
  const { episodeId, setEpisodeId, roleId, setRoleId } = useWorkspace();
  const { episodes } = useSetup();
  const options = (staff: boolean) => ROLES.filter((r) => r.staff === staff).map((r) => <option key={r.id} value={r.id}>{r.label}</option>);

  return (
    <header className="top-bar">
      <label className="episode-picker">
        <span>Episode</span>
        <select value={episodeId} onChange={(e) => setEpisodeId(e.target.value)}>
          {episodeChoices(episodes).map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
      </label>
      <SearchDialog />
      <select className="role-picker" aria-label="Preview as role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
        {options(true)}
        <optgroup label="Not built yet">{options(false)}</optgroup>
      </select>
    </header>
  );
}
