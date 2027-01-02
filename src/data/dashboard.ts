/**
 * Everything the dashboard shows, as sample data, plus the rules for showing it.
 * To go live, replace the constants with database reads and keep the functions.
 * Roles here only change what is displayed. They are not access control.
 */
import type { IconName } from "@/components/icon";
import { maySee } from "./me";
import type { Episode } from "./setup";

export type Role = { id: string; label: string; staff: boolean };
export type MenuItem = { label: string; href: string; icon: IconName; group: "main" | "support" };
/** `episodeId` is the episode to pick when the tile is opened. */
export type Tile = { title: string; note: string; href: string; episodeId?: string };
export type LastOpened = { episodeId: string; record: { title: string; scopeName: string; href: string } | null };
export type SearchItem = { title: string; note: string; href: string };

export const ROLES: Role[] = [
  { id: "full", label: "Full access", staff: true },
  { id: "creative", label: "Creative", staff: true },
  { id: "local-hero", label: "Local Hero", staff: false },
  { id: "candidate", label: "Candidate", staff: false },
  { id: "vendor", label: "Vendor", staff: false },
  { id: "artist", label: "Artist / Agent", staff: false },
  { id: "partner", label: "Partner", staff: false },
  { id: "sponsor", label: "Sponsor", staff: false },
];

/** The choices in the top bar: everything, the company, or one active episode. */
export const episodeChoices = (episodes: Episode[]) => [
  { id: "all", label: "All operations" },
  ...(maySee("company") ? [{ id: "global", label: "FON Global" }] : []),
  ...episodes.filter((e) => e.status === "active").map((e) => ({ id: e.id, label: e.name })),
];

/** Real episodes for the front page. Past ones and the illustrative one are left out. */
export function homeEpisodes(episodes: Episode[], today: string) {
  const shown = episodes.filter((e) => e.status === "active" && !e.illustrative && !(e.date && today && e.date < today));
  return { dated: shown.filter((e) => e.date).sort((a, b) => a.date!.localeCompare(b.date!)), undated: shown.filter((e) => !e.date) };
}

const FULL_ACCESS_ONLY = ["/setup", "/settings"];

const MENU: MenuItem[] = [
  { label: "Company Home", href: "/", icon: "home", group: "main" },
  { label: "Janus", href: "/janus", icon: "chat", group: "main" },
  { label: "My Work", href: "/my-work", icon: "check", group: "main" },
  { label: "Workspaces", href: "/workspaces", icon: "grid", group: "main" },
  { label: "Website CMS", href: "/website-cms", icon: "page", group: "main" },
  { label: "Projects & Tasks", href: "/projects-tasks", icon: "layers", group: "main" },
  { label: "Chat", href: "/chat", icon: "inbox", group: "main" },
  { label: "Setup", href: "/setup", icon: "sliders", group: "main" },
  { label: "Settings", href: "/settings", icon: "gear", group: "main" },
  { label: "AI employees", href: "/ai-employees", icon: "brain", group: "support" },
];

/** Addresses with a real screen. */
export const BUILT_SCREENS = ["", "my-work", "google-files", "workspaces", "archive", "website", "website-cms", "projects-tasks", "cases", "directory", "crew", "onboarding", "profile", "bookings", "offers", "advancing", "artist-approvals", "visuals", "purchases", "suppliers", "production", "schedule", "show-day", "readiness", "venue", "accreditation", "sponsors", "proposals", "fulfilment", "partners", "responsibilities", "forms", "finance", "budget", "sales", "settlements", "closing", "merchandise", "products", "transfers", "stand-sales", "stock-counts", "performance", "customer-journey", "audience", "journeys", "campaigns", "posts", "ads", "promoters", "attribution", "tickets", "service", "press", "creative-production", "episode-dna", "references", "creative-direction", "moodboard", "guides", "creative-learning", "asset-library", "media-library", "shared-files", "contributions", "calendar", "pages", "chat", "outside-access", "portal", "setup", "settings", "ai-employees", "command-center", "reports", "feedback", "janus", "role-guides", "help"];

const selectedName = (episodes: Episode[], id: string) => episodes.find((e) => e.id === id && e.status === "active")?.name;
const currentName = (episodes: Episode[]) => episodes.find((e) => e.status === "active" && !e.illustrative)?.name ?? "No episode yet";

export const isStaff = (roleId: string) => ROLES.some((r) => r.id === roleId && r.staff);
/** Preview only: hides administration from other roles, and everything but the portal from people outside. It protects nothing. */
export const mayOpen = (roleId: string, path: string) => (isStaff(roleId) ? roleId === "full" || !FULL_ACCESS_ONLY.includes(path) : path === "/portal");

export function menuFor(roleId: string): MenuItem[] {
  return MENU.filter((item) => mayOpen(roleId, item.href));
}

/** The page of one event: its tasks, pages and modules. */
export const workspaceHref = (episodeId: string) => `/workspaces?episode=${encodeURIComponent(episodeId)}`;

export function workspaceTiles(episodes: Episode[], episodeId: string, last?: LastOpened): Tile[] {
  const selected = selectedName(episodes, episodeId);
  const opened = selected ? { id: episodeId, name: selected } : last && { id: last.episodeId, name: selectedName(episodes, last.episodeId) };
  return [
    ...(opened?.name ? [{ title: "Last episode", note: opened.name, href: workspaceHref(opened.id), episodeId: opened.id }] : []),
    ...(last?.record ? [{ title: "Last working record", note: `${last.record.scopeName} · ${last.record.title}`, href: last.record.href }] : []),
    { title: "Projects & Tasks", note: "All permitted departments and episodes", href: "/projects-tasks" },
    { title: "Creative production", note: "Assignments, briefs and current production guide", href: "/creative-production" },
    { title: "My Work", note: "Personal tasks and approvals", href: "/my-work" },
    { title: "Episode Command Center", note: selected ?? currentName(episodes), href: "/command-center" },
  ];
}

export function directoryTiles(episodes: Episode[], episodeId: string): Tile[] {
  const episode = selectedName(episodes, episodeId) ?? currentName(episodes);
  return [
    { title: "People & organisation", note: "Teams, reporting lines and contacts", href: "/directory" },
    { title: "Crew & freelancers", note: "Staffing requests and episode engagements", href: "/crew" },
    { title: "Purchases", note: "Requests, quotes, orders and receiving", href: "/purchases" },
    { title: "Episode DNA", note: `Creative studio · ${episode}`, href: "/episode-dna" },
    { title: "Asset Library", note: "Brand, artwork and design references", href: "/asset-library" },
    { title: "Media Library", note: "Photography and video references", href: "/media-library" },
    { title: "Pages & guides", note: "Episode documents and original guide", href: "/pages" },
  ];
}

/** Screens that contain every word of the query, each once. */
export function searchItems(roleId: string, episodes: Episode[], episodeId: string, query: string): SearchItem[] {
  const all: SearchItem[] = [
    ...workspaceTiles(episodes, episodeId).filter((tile) => tile.title !== "Last episode"),
    ...directoryTiles(episodes, episodeId),
    ...episodes.filter((e) => e.status === "active" && !e.illustrative).map((e) => ({ title: e.name, note: `${e.city} · ${e.code}`, href: workspaceHref(e.id) })),
    ...menuFor(roleId).map((item) => ({ title: item.label, note: item.href === "/janus" ? "Talk with the assistant on a whole page" : "", href: item.href })),
    { title: "Archive", note: "Past events and ideas that never opened", href: "/archive" },
    ...episodes.filter((e) => e.status === "archived").map((e) => ({ title: e.name, note: `${e.archived!.kind === "held" ? "Past event" : "Never opened"} · ${e.code}`, href: `/archive?episode=${e.id}` })),
    { title: "Help", note: "Every part of the portal, with pictures", href: "/help" },
    { title: "Google files", note: "Folders that FoN keeps in Google Drive", href: "/google-files" },
    { title: "Cases", note: "Agreements with crew, vendors, artists, partners and sponsors", href: "/cases" },
    { title: "Outside access", note: "Invitations, portals and arrival instructions", href: "/outside-access" },
    { title: "Contracts & onboarding", note: "From the accepted offer to the first shift", href: "/onboarding" },
    { title: "Bookings", note: "Artists, holds and confirmed sets", href: "/bookings" },
    { title: "Offers", note: "Artist offers and counteroffers", href: "/offers" },
    { title: "Advancing", note: "Riders, travel and day sheets", href: "/advancing" },
    { title: "Artist approvals", note: "What an artist must approve before use", href: "/artist-approvals" },
    { title: "Visual production / LIVUALS", note: "Screens and cues for each set", href: "/visuals" },
    { title: "Suppliers", note: "Companies, documents and their orders", href: "/suppliers" },
    { title: "Production overview", note: "Opening decisions and what is missing", href: "/production" },
    { title: "Stage scheduling", note: "Timetable, soundchecks and releases", href: "/schedule" },
    { title: "Show day", note: "Now and next, control and incidents", href: "/show-day" },
    { title: "Readiness & documents", note: "Permits, certificates and reviews", href: "/readiness" },
    { title: "Vendors & venue", note: "Plots and traders on the site", href: "/venue" },
    { title: "Accreditation planning", note: "Passes, zones and the provider", href: "/accreditation" },
    { title: "Sponsor pipeline", note: "Companies, owners and next steps", href: "/sponsors" },
    { title: "Sponsorship proposals", note: "Versions, reviews and who received them", href: "/proposals" },
    { title: "Sponsorship fulfilment", note: "Places to sell, won deals and proof", href: "/fulfilment" },
    { title: "Partners & Local Heroes", note: "Agreed scope and next steps", href: "/partners" },
    { title: "Responsibilities & drives", note: "Who does what, line by line, and annexes", href: "/responsibilities" },
    { title: "Forms, consent & access", note: "Partner form, permissions and guest needs", href: "/forms" },
    { title: "Finance ledger", note: "Everything to pay and to receive", href: "/finance" },
    { title: "Budget & cash", note: "Plan, agreed amounts and cash by day", href: "/budget" },
    { title: "Sales", note: "Tickets, bar and shop, refunds and payouts", href: "/sales" },
    { title: "Partner settlements", note: "Shares from real sales", href: "/settlements" },
    { title: "Closing", note: "Open points and final reports", href: "/closing" },
    { title: "Merchandise stock", note: "What is where, kept and damaged goods", href: "/merchandise" },
    { title: "Products", note: "Sizes, colours, codes and prices", href: "/products" },
    { title: "Transfers", note: "Goods between storage and stands", href: "/transfers" },
    { title: "Sales & returns", note: "Till lines, sales and refunds of the shop", href: "/stand-sales" },
    { title: "Counts & closing", note: "Stock counts and the merchandise report", href: "/stock-counts" },
    { title: "Performance", note: "Tickets, campaigns and how fresh the figures are", href: "/performance" },
    { title: "Customer journey", note: "What a visitor goes through, stage by stage", href: "/customer-journey" },
    { title: "Audience CRM", note: "People, permissions, orders and groups", href: "/audience" },
    { title: "Automated journeys", note: "Messages in steps, tried with an invented person", href: "/journeys" },
    { title: "Campaign drafts", note: "Goals, limits, messages and send lists", href: "/campaigns" },
    { title: "Posts & calendar", note: "Every post of every event", href: "/posts" },
    { title: "Ads & decisions", note: "Results side by side and what we do", href: "/ads" },
    { title: "Promoter & creator links", note: "Links, codes and commission", href: "/promoters" },
    { title: "Attribution", note: "What came before a ticket order", href: "/attribution" },
    { title: "Ticket sales", note: "Ticket types, the shop and Finance", href: "/tickets" },
    { title: "Customer service", note: "Questions from guests", href: "/service" },
    { title: "Website", note: "What visitors see", href: "/website" },
    { title: "Website content", note: "Pages, events, articles and the archive of the public site", href: "/website-cms" },
    { title: "PR workspace", note: "Releases, journalists and coverage", href: "/press" },
    { title: "Dashboards & reporting", note: "Figures, what they mean, differences and saved reports", href: "/reports" },
    { title: "Calendar", note: "Events, holds, milestones and deadlines", href: "/calendar" },
    { title: "My profile", note: "", href: "/profile" },
  ];
  const unique = all.filter((item, i) => all.findIndex((other) => other.href === item.href && other.title === item.title) === i);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return unique.filter((item) => {
    const text = `${item.title} ${item.note}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
