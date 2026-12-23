/**
 * Everything the dashboard shows, as sample data, plus the rules for showing it.
 * To go live, replace the constants with database reads and keep the functions.
 * Roles here only change what is displayed. They are not access control.
 */
import type { IconName } from "@/components/icon";

export type Role = { id: string; label: string; staff: boolean };
export type Episode = { id: string; label: string; name?: string };
export type MenuItem = { label: string; href: string; icon: IconName; group: "main" | "support" };
export type Tile = { title: string; note: string; href: string };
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

export const EPISODES: Episode[] = [
  { id: "all", label: "All operations" },
  { id: "global", label: "FON Global" },
  { id: "s2-demo", label: "Club Takeover", name: "Club Takeover" },
  { id: "s2-e03", label: "Lis Be Freaks", name: "Lis Be Freaks" },
];

export const EPISODES_IN_DEVELOPMENT = [
  { code: "E03", name: "Lis Be Freaks", place: "Lisbon, Portugal · S2/E03", status: "In development", href: "/episodes" },
];

const DEFAULT_EPISODE_NAME = "Lis Be Freaks";
const FULL_ACCESS_ONLY = ["/setup", "/settings"];

const MENU: MenuItem[] = [
  { label: "Company Home", href: "/", icon: "home", group: "main" },
  { label: "My Work", href: "/my-work", icon: "layers", group: "main" },
  { label: "Workspaces", href: "/workspaces", icon: "grid", group: "main" },
  { label: "Projects & Tasks", href: "/projects-tasks", icon: "layers", group: "main" },
  { label: "Chat", href: "/chat", icon: "inbox", group: "main" },
  { label: "Setup", href: "/setup", icon: "gear", group: "main" },
  { label: "Settings", href: "/settings", icon: "gear", group: "main" },
  { label: "AI employees", href: "/ai-employees", icon: "brain", group: "support" },
];

/** Addresses with a real screen. */
export const BUILT_SCREENS = ["", "my-work", "projects-tasks", "settings"];

/** Every address the dashboard links to that has no screen yet. */
export const UNBUILT_SCREENS: Record<string, string> = {
  workspaces: "Workspaces",
  chat: "Chat",
  setup: "Setup",
  "ai-employees": "AI employees",
  profile: "My profile",
  website: "Website",
  episodes: "Episodes",
  "command-center": "Episode Command Center",
  "creative-production": "Creative production",
  directory: "People & organisation",
  crew: "Crew & freelancers",
  purchases: "Purchases",
  "episode-dna": "Episode DNA",
  "asset-library": "Asset Library",
  "media-library": "Media Library",
  pages: "Pages & guides",
};

const selectedEpisodeName = (episodeId: string) => EPISODES.find((e) => e.id === episodeId)?.name;

/** Preview only: hides administration from other roles, but protects nothing. */
export const mayOpen = (roleId: string, path: string) => roleId === "full" || !FULL_ACCESS_ONLY.includes(path);

export function menuFor(roleId: string): MenuItem[] {
  return MENU.filter((item) => mayOpen(roleId, item.href));
}

export function workspaceTiles(episodeId: string): Tile[] {
  const selected = selectedEpisodeName(episodeId);
  return [
    ...(selected ? [{ title: "Last episode", note: selected, href: "/episodes" }] : []),
    { title: "Projects & Tasks", note: "All permitted departments and episodes", href: "/projects-tasks" },
    { title: "Creative production", note: "Assignments, briefs and current production guide", href: "/creative-production" },
    { title: "My Work", note: "Personal tasks and approvals", href: "/my-work" },
    { title: "Episode Command Center", note: selected ?? DEFAULT_EPISODE_NAME, href: "/command-center" },
  ];
}

export function directoryTiles(episodeId: string): Tile[] {
  const episode = selectedEpisodeName(episodeId) ?? DEFAULT_EPISODE_NAME;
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

/** Destinations shown on the dashboard that contain every word of the query, one per address. */
export function searchItems(roleId: string, episodeId: string, query: string): SearchItem[] {
  const all: SearchItem[] = [
    ...workspaceTiles(episodeId).filter((tile) => tile.title !== "Last episode"),
    ...directoryTiles(episodeId),
    ...EPISODES_IN_DEVELOPMENT.map((e) => ({ title: e.name, note: e.place, href: e.href })),
    ...menuFor(roleId).map((item) => ({ title: item.label, note: "", href: item.href })),
    { title: "My profile", note: "", href: "/profile" },
  ];
  const unique = all.filter((item, i) => all.findIndex((other) => other.href === item.href) === i);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return unique.filter((item) => {
    const text = `${item.title} ${item.note}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
