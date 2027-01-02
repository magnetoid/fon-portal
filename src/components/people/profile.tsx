"use client";

import { useState } from "react";
import { DENSITIES, setDensity, useDensity } from "@/data/density";
import { changePerson, type Person } from "@/data/people";
import { changePeople, usePeople } from "@/data/people-store";
import { useSettings } from "@/data/settings-store";
import { CURRENT_PERSON_ID } from "@/data/work";
import { setLook, setTheme, useLook, useTheme } from "@/data/theme";
import { LOOKS } from "@/data/theme-script";
import { TextField } from "../work/fields";
import { PeoplePage, TeamCard } from "./parts";
import { PhotoField } from "./photo";

export function ProfileScreen() {
  const me = usePeople().find((p) => p.id === CURRENT_PERSON_ID);
  return (
    <PeoplePage title="My profile" note="What colleagues see about you. Sign-in and permissions are separate.">
      {me ? <Editor key={JSON.stringify({ ...me, photo: "" })} me={me} /> : <p className="empty">Your record is missing. Reset people below to bring it back.</p>}
      <Appearance />
    </PeoplePage>
  );
}

/** Every choice shows at once, so there is nothing to save. */
function Appearance() {
  const density = useDensity(), look = useLook(), theme = useTheme();
  return (
    <fieldset className="panel look" id="appearance">
      <legend>Appearance</legend>
      <h3>Theme</h3>
      <div className="look-choices look-themes" role="radiogroup" aria-label="Theme">{LOOKS.map((l) => (
        <label key={l.id}>
          <span className="look-sample" data-look={l.id} data-theme={theme} aria-hidden="true"><i><b /><b /><b /><b /></i><span><em /><u /><u /><s /><s /></span></span>
          <span><input type="radio" name="look" checked={look === l.id} onChange={() => setLook(l.id)} /><b>{l.label}</b><small>{l.note}</small></span>
        </label>
      ))}</div>
      <h3>Light or dark</h3>
      <div className="look-choices" role="radiogroup" aria-label="Light or dark">{([["light", "Light", "Dark text on a light page."], ["dark", "Dark", "Light text on a dark page. Also in your menu, top right."]] as const).map(([id, label, note]) => (
        <label key={id}><input type="radio" name="theme" checked={theme === id} onChange={() => setTheme(id)} /><span><b>{label}</b><small>{note}</small></span></label>
      ))}</div>
      <h3>Space</h3>
      <div className="look-choices" role="radiogroup" aria-label="Space">{DENSITIES.map((d) => (
        <label key={d.id}>
          <input type="radio" name="density" checked={density === d.id} onChange={() => setDensity(d.id)} />
          <span className={`look-picture look-${d.id}`} aria-hidden="true"><i /><span><b /><b /><b /><b /></span></span>
          <span><b>{d.label}</b><small>{d.note}</small></span>
        </label>
      ))}</div>
      <p className="quiet">Only you see these choices. They are kept in this browser, so choose again on another computer or phone.</p>
    </fieldset>
  );
}

function Editor({ me }: { me: Person }) {
  const { teams } = useSettings();
  const [draft, setDraft] = useState(me);
  const [problem, setProblem] = useState("");
  const set = (change: Partial<Person>) => setDraft({ ...draft, ...change });
  // The photo is saved by itself, so it is never part of the unsaved details.
  const shown = { ...draft, photo: me.photo };
  const changed = JSON.stringify({ ...shown, photo: "" }) !== JSON.stringify({ ...me, photo: "" });
  return (
    <div className="profile">
      <form className="panel" noValidate onSubmit={(e) => { e.preventDefault(); const { name, zone, email, whatsapp, shareEmail, shareWhatsapp, away } = draft; setProblem(changePeople((all) => changePerson(all, me.id, { name, zone, email, whatsapp, shareEmail, shareWhatsapp, away }))); }}>
        <h2>Your details</h2>
        <PhotoField me={me} />
        <div className="record-fields two">
          <TextField label="Name colleagues see" value={draft.name} onChange={(name) => set({ name })} />
          <TextField label="Time zone" placeholder="Europe/Lisbon" value={draft.zone} onChange={(zone) => set({ zone })} />
          <TextField label="Work email" type="email" value={draft.email} onChange={(email) => set({ email })} />
          <TextField label="WhatsApp with country code" type="tel" placeholder="+351 912 345 678" value={draft.whatsapp} onChange={(whatsapp) => set({ whatsapp })} />
        </div>
        <label className="check"><input type="checkbox" checked={draft.shareEmail} onChange={(e) => set({ shareEmail: e.target.checked })} /> Colleagues can email me</label>
        <label className="check"><input type="checkbox" checked={draft.shareWhatsapp} onChange={(e) => set({ shareWhatsapp: e.target.checked })} /> Colleagues can write to me on WhatsApp</label>
        <div className="stacked"><TextField label="Away" placeholder="For example: 2 to 6 January" value={draft.away} onChange={(away) => set({ away })} /></div>
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <div className="form-actions"><button className="button button-primary" disabled={!changed}>Save profile</button></div>
      </form>
      <section className="panel" aria-label="Your card">
        <p className="quiet">{changed ? "Your card after you save" : "Your card"}</p>
        <TeamCard person={shown} team={teams.find((t) => t.id === me.teamId)?.name ?? ""} />
      </section>
    </div>
  );
}
