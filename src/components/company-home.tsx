"use client";

import Link from "next/link";
import { useRef } from "react";
import { directoryTiles, EPISODES_IN_DEVELOPMENT, workspaceTiles, type Tile } from "@/data/dashboard";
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
        <Link href="/episodes" className="button">Open episodes</Link>
      </section>

      <section className="block" aria-labelledby="workspace-title">
        <header>
          <h2 id="workspace-title">Your workspace</h2>
          <Link href="/profile" className="button button-small">Resume welcome &amp; profile</Link>
        </header>
        <p>Set up your local profile when you’re ready. You can return to it any time.</p>
        <Tiles tiles={workspaceTiles(episodeId)} />
      </section>

      <section className="block" aria-labelledby="episodes-title">
        <header>
          <h2 id="episodes-title">Episodes</h2>
          <Link href="/episodes" className="button button-small">All episodes</Link>
        </header>
        <h3>Upcoming · confirmed dates</h3>
        <p>No upcoming dates are confirmed here.</p>
        <h3>In development / date to confirm</h3>
        {EPISODES_IN_DEVELOPMENT.map((episode) => (
          <Link key={episode.code} href={episode.href} className="episode">
            <strong>{episode.code}</strong>
            <span>
              <b>{episode.name}</b>{" "}
              <small>{episode.place}</small>
            </span>
            <span className="status">{episode.status}</span>
          </Link>
        ))}
      </section>

      <section className="block" aria-labelledby="directory-title">
        <header>
          <h2 id="directory-title">Company directory &amp; tools</h2>
        </header>
        <Tiles tiles={directoryTiles(episodeId)} />
      </section>
    </>
  );
}
