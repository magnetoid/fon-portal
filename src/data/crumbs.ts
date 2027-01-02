/** Where a screen stands in the portal, for the line in the top bar. tests/crumbs.test.tsx checks that every screen has its place. */
export type Place = { label: string; href: string; group?: string };
/** One step on the way. `places` are the ones to choose from at this step, `at` is the one chosen. Without `href` it is where you are. */
export type Crumb = { label: string; href?: string; list: string; at: string; places: Place[] };

/** The names of the modules are the ones above their tabs. */
const MODULES: [module: string, screens: [label: string, path: string][]][] = [
  ["Artists", [["Bookings", "/bookings"], ["Offers", "/offers"], ["Advancing", "/advancing"], ["Artist approvals", "/artist-approvals"], ["Visual production / LIVUALS", "/visuals"]]],
  ["Commercial & Partners", [["Sponsor pipeline", "/sponsors"], ["Sponsorship proposals", "/proposals"], ["Sponsorship fulfilment", "/fulfilment"], ["Partners & Local Heroes", "/partners"], ["Responsibilities & drives", "/responsibilities"], ["Forms, consent & access", "/forms"]]],
  ["Creative & Content", [["Creative production", "/creative-production"], ["Episode DNA", "/episode-dna"], ["Reference bank", "/references"], ["Creative direction", "/creative-direction"], ["Moodboard", "/moodboard"], ["Creative learning", "/creative-learning"]]],
  ["Finance", [["Ledger", "/finance"], ["Budget & cash", "/budget"], ["Sales", "/sales"], ["Partner settlements", "/settlements"], ["Closing", "/closing"]]],
  ["Marketing & CRM", [["Performance", "/performance"], ["Customer journey", "/customer-journey"], ["Audience CRM", "/audience"], ["Automated journeys", "/journeys"], ["Campaign drafts", "/campaigns"], ["Posts & calendar", "/posts"], ["Ads & decisions", "/ads"], ["Promoter & creator links", "/promoters"], ["Attribution", "/attribution"], ["Ticket sales", "/tickets"]]],
  ["Media", [["Media Library", "/media-library"], ["Google files", "/google-files"], ["Shared links", "/shared-files"], ["Contributions", "/contributions"], ["Asset Library", "/asset-library"]]],
  ["Merchandise", [["Merchandise stock", "/merchandise"], ["Products", "/products"], ["Transfers", "/transfers"], ["Sales & returns", "/stand-sales"], ["Counts & closing", "/stock-counts"]]],
  ["People", [["People & organisation", "/directory"], ["Crew & freelancers", "/crew"], ["Contracts & onboarding", "/onboarding"], ["My profile", "/profile"]]],
  ["Procurement", [["Purchases", "/purchases"], ["Suppliers", "/suppliers"]]],
  ["Production", [["Production overview", "/production"], ["Stage scheduling", "/schedule"], ["Show day", "/show-day"], ["Readiness & documents", "/readiness"], ["Vendors & venue", "/venue"], ["Accreditation planning", "/accreditation"]]],
  ["Website", [["Website CMS", "/website-cms"], ["Customer service", "/service"], ["PR workspace", "/press"]]],
];
/** Screens that stand by themselves. */
const SINGLE: Record<string, string> = {
  "/": "Company Home",
   "/janus": "Janus", "/my-work": "My Work", "/workspaces": "Workspaces", "/archive": "Archive", "/projects-tasks": "Projects & Tasks", "/chat": "Chat", "/setup": "Setup", "/settings": "Settings", "/ai-employees": "AI employees", "/calendar": "Calendar",
  "/pages": "Pages & guides", "/guides": "Hosted guide", "/cases": "Cases", "/outside-access": "Outside access", "/command-center": "Episode Command Center", "/reports": "Dashboards & reporting", "/help": "Help", "/role-guides": "Role guides", "/feedback": "Feedback",
};
/** What stands behind “?view=” in Setup and in Settings. The first is the one without an address of its own. */
export const VIEW_NAMES: Record<string, Record<string, string>> = {
  "/setup": { overview: "Overview", new: "New episode", idea: "Evaluate an idea", ai: "Train an AI employee", responsibilities: "Responsibilities", scope: "Episode scope", budget: "Budget & cash flow", tasks: "Task generator", figma: "Figma templates", documents: "Documents & templates" },
  "/settings": { workspace: "Workspace defaults", users: "Users", teams: "Teams", roles: "Roles & permissions", emails: "Lifecycle emails", outbox: "Local outbox", integrations: "Integrations & APIs", mcp: "AI & MCP", knowledge: "Company knowledge", personal: "Personal data", history: "Change history" },
};

/** The first step: every screen that stands by itself, then the modules. A module opens its first screen. */
const PLACES: Place[] = [
  ...Object.entries(SINGLE).map(([href, label]) => ({ href, label, group: "Screens" })),
  ...MODULES.map(([label, screens]) => ({ href: screens[0][1], label, group: "Modules" })),
];

/** The steps after the episode. `may` leaves out what this person cannot open. `inside` is the page or past event that is open on the screen, with the others next to it. */
export function crumbsFor(path: string, view = "", may: (path: string) => boolean = () => true, inside?: Omit<Crumb, "href">): Crumb[] {
  if (path === "/portal") return [{ label: "My portal", list: "", at: path, places: [] }];
  const module = MODULES.find(([, screens]) => screens.some(([, p]) => p === path)), name = module ? module[1].find(([, p]) => p === path)![0] : SINGLE[path];
  const top = (label: string, at: string): Crumb => ({ label, list: "Screens and modules", at, places: PLACES.filter((p) => may(p.href)) });
  if (!name) return [top(SINGLE["/"], "/")];
  const steps = module ? [top(module[0], module[1][0][1]), { label: name, list: `Screens in ${module[0]}`, at: path, places: module[1].map(([label, href]) => ({ label, href })) }] : [top(name, path)];
  const views = Object.entries(VIEW_NAMES[path] ?? {}).map(([id, label], i) => ({ id, label, href: i ? `${path}?view=${id}` : path }));
  const shown = views.find((v) => v.id === view) ?? views[0];
  if (shown) steps.push({ label: shown.label, list: `Parts of ${name}`, at: shown.href, places: views.map(({ label, href }) => ({ label, href })) });
  else if (inside) steps.push(inside);
  return steps.map((c, i) => (i < steps.length - 1 ? { ...c, href: c.at } : c));
}
