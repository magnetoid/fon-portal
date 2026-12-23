"use client";

import Link from "next/link";
import { useRef } from "react";
import { directoryTiles, homeEpisodes, workspaceTiles, type Tile } from "@/data/dashboard";
import type { Episode } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { formatDate } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Logo } from "./logo";
import { useWorkspace } from "./workspace";

function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((tile) => (
        <Link key={tile.title} href={tile.href} className="tile">
          <span>
            <b>{tile.title}</b>{" "}
            <small>{tile.note}</small>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      ))}
    </div>
  );
}

function Episodes({ episodes, today }: { episodes: Episode[]; today: string }) {
  return episodes.map((e) => (
    <Link key={e.id} href="/workspaces" className="episode">
      <strong>{e.code.split("/")[1]}</strong>
      <span>
        <b>{e.name}</b>{" "}
        <small>{e.city || "City to confirm"} · {e.code}</small>
      </span>
      <span className="status">{e.date ? formatDate(e.date, today) : "In development"}</span>
    </Link>
  ));
}

function Help() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="help-button" aria-label="Developer help: Company Home" onClick={() => dialog.current?.showModal()}>?</button>
      <dialog ref={dialog} className="help-dialog" aria-labelledby="help-title">
        <h2 id="help-title">Company Home</h2>
        <p>The brand view: shortcuts to your work, the episodes, and the company tools. Everything here is sample data.</p>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  );
}

export function CompanyHome() {
  const { episodeId, roleId } = useWorkspace();
  const { episodes } = useSetup();
  const today = useToday();
  const { dated, undated } = homeEpisodes(episodes, today);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="page-title">
            <h1>Company Home</h1>
            {roleId === "full" ? <Help /> : null}
          </div>
          <p>Season 2 / Company workspace</p>
        </div>
        <div className="page-actions">
          <Link href="/profile" className="button button-small">My profile</Link>
          <Link href="/website" className="button button-primary">View website</Link>
        </div>
      </div>

      <section className="season" aria-labelledby="season-title">
        <Logo large />
        <div>
          <h2 id="season-title">Season 2</h2>
          <p>Freaks of Nature is part of Disrupt. We bring places to life through music, art and personality.</p>
        </div>
        <Link href="/workspaces" className="button">Open episodes</Link>
      </section>

      <section className="block" aria-labelledby="workspace-title">
        <header>
          <h2 id="workspace-title">Your workspace</h2>
          <Link href="/profile" className="button button-small">Resume welcome &amp; profile</Link>
        </header>
        <p>Set up your local profile when you’re ready. You can return to it any time.</p>
        <Tiles tiles={workspaceTiles(episodes, episodeId)} />
      </section>

      <section className="block" aria-labelledby="episodes-title">
        <header>
          <h2 id="episodes-title">Episodes</h2>
          <Link href="/workspaces" className="button button-small">All episodes</Link>
        </header>
        <h3>Upcoming · confirmed dates</h3>
        {dated.length ? <Episodes today={today} episodes={dated} /> : <p>No upcoming dates are confirmed here.</p>}
        <h3>In development / date to confirm</h3>
        {undated.length ? <Episodes today={today} episodes={undated} /> : <p>Nothing in development.</p>}
      </section>

      <section className="block" aria-labelledby="directory-title">
        <header>
          <h2 id="directory-title">Company directory &amp; tools</h2>
        </header>
        <Tiles tiles={directoryTiles(episodes, episodeId)} />
      </section>
    </>
  );
}
