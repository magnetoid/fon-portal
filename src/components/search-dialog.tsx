"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useArtists } from "@/data/artists-store";
import { searchItems } from "@/data/dashboard";
import { useCommercial } from "@/data/commercial-store";
import { useCases } from "@/data/cases-store";
import { useFinance } from "@/data/finance-store";
import { useMarketing, usePress } from "@/data/marketing-store";
import { useMedia } from "@/data/media-store";
import { useMerchandise } from "@/data/merchandise-store";
import { useHiring, usePeople } from "@/data/people-store";
import { useProduction } from "@/data/production-store";
import { usePurchasing } from "@/data/purchases-store";
import { searchRecords } from "@/data/search";
import type { SearchItem } from "@/data/dashboard";
import { stateText } from "@/data/file-search";
import { useFileHits } from "./file-hits";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes, useSetup } from "@/data/setup-store";
import { useShared } from "@/data/shared-store";
import { useWork } from "@/data/work-store";
import { Icon } from "./icon";
import { useWorkspace } from "./workspace";

export function SearchDialog() {
  const { roleId, episodeId } = useWorkspace();
  const { episodes, documents } = useSetup();
  const { users } = useSettings();
  const { pages } = useShared();
  const work = useWork();
  const cases = useCases(roleId);
  const scopes = useScopes();
  const may = useAccess(roleId);
  const people = usePeople().filter((p) => p.places.some((x) => may("People & organisation", x.scope, "read")));
  const vacancies = useHiring().vacancies.filter((v) => may("Crew & freelancers", v.scope, "read"));
  const artists = useArtists();
  const bookings = artists.bookings.filter((b) => may("Bookings", b.scope, "read"));
  const approvals = artists.approvals.filter((a) => may("Artist approvals", artists.bookings.find((b) => b.id === a.bookingId)!.scope, "read"));
  const purchasing = usePurchasing();
  const purchases = purchasing.purchases.filter((p) => may("Purchases", p.scope, "read"));
  const vendors = scopes.some((x) => may("Purchases", x.id, "read")) ? purchasing.vendors : [];
  const production = useProduction();
  const requirements = production.requirements.filter((x) => may("Readiness & documents", x.scope, "read"));
  const incidents = production.incidents.filter((x) => may("Show day", x.scope, "read"));
  const { accounts, ...commercial } = useCommercial();
  const opportunities = commercial.opportunities.filter((x) => may("Sponsor pipeline", x.scope, "read"));
  const expenses = useFinance().expenses.filter((x) => may("Budgets, cash & settlements", x.scope, "read") && may("Budgets, cash & settlements", x.scope, "finance"));
  const allProducts = useMerchandise().products;
  const products = scopes.some((x) => may("Catalog, stock & orders", x.id, "read")) ? allProducts : [];
  const assets = useMedia().assets.filter((a) => may("Media Library", a.scope, "read"));
  const marketing = useMarketing();
  const press = usePress();
  const campaigns = marketing.campaigns.filter((x) => may("Campaign drafts", x.scope, "read"));
  const placements = marketing.placements.filter((x) => may(x.kind === "post" ? "Posts & calendar" : x.kind === "ad" ? "Ads & decisions" : "Promoter & creator links", x.scope, "read"));
  const releases = press.releases.filter((x) => may("PR workspace", x.scope, "read"));
  const coverage = press.coverage.filter((x) => x.state !== "wrong" && may("PR workspace", x.scope, "read"));
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const files = useFileHits(query);
  const results: (SearchItem & { file?: (typeof files.hits)[number] })[] = [...searchItems(roleId, episodes, episodeId, query), ...searchRecords(roleId, { work, cases, people, vacancies, bookings, approvals, purchases, vendors, requirements, incidents, accounts, opportunities, expenses, products, assets, campaigns, placements, releases, coverage, pages, users, documents, scopes }, query),
    ...files.hits.map((file) => ({ title: file.name, note: ["Uploaded file", file.label].filter(Boolean).join(" · "), href: file.href, file }))];

  function open() {
    if (dialog.current?.open) return;
    setQuery("");
    setActive(0);
    dialog.current?.showModal();
  }
  const close = () => dialog.current?.close();

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.getElementById(`search-result-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  function onInputKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!results.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + results.length) % results.length);
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      if (results[active].file) window.open(results[active].href, "_blank", "noopener");
      else router.push(results[active].href);
      close();
    }
  }

  return (
    <>
      <button type="button" className="search-button" onClick={open} aria-haspopup="dialog">
        <Icon name="search" size={19} />
        <span>Search workspace</span>
        <kbd aria-hidden="true">⌘ K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="search-dialog"
        aria-label="Search workspace"
        onClick={(event) => event.target === dialog.current && close()}
      >
        <div className="search-field">
          <Icon name="search" size={19} />
          <input
            autoFocus
            role="combobox"
            aria-label="Search workspace"
            aria-expanded={results.length > 0}
            aria-controls="search-results"
            aria-activedescendant={results.length ? `search-result-${active}` : undefined}
            placeholder="Search screens, work, pages and people…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
          />
        </div>
        <div id="search-results" role="listbox" aria-label="Results" className="search-results">
          {results.map((item, i) => {
            const own = { id: `search-result-${i}`, role: "option", "aria-selected": i === active, tabIndex: -1, onClick: close, onMouseMove: () => setActive(i) };
            const f = item.file;
            // A file opens beside the portal. A Link would fetch it before anybody asks.
            return f ? (
              <a key={`file ${f.id}`} {...own} href={f.href} target="_blank" rel="noopener noreferrer">
                <b>{item.title}</b> <small>{item.note}</small>{" "}
                {f.hit ? <small className="excerpt">{f.before}<mark>{f.hit}</mark>{f.after}</small> : stateText(f.state) ? <small>{stateText(f.state)}</small> : null}
              </a>
            ) : (
              <Link key={`${item.href} ${item.title} ${i}`} {...own} href={item.href}>
                <b>{item.title}</b>{" "}
                {item.note ? <small>{item.note}</small> : null}
              </Link>
            );
          })}
        </div>
        <p role="status" className="search-empty">{results.length ? "" : files.looking ? "Looking inside files…" : `Nothing matches “${query.trim()}”.`}</p>
      </dialog>
    </>
  );
}
