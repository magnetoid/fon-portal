/** Where a screen stands in the portal, for the line in the top bar. tests/crumbs.test.tsx checks that every screen has its place. */
export type Crumb = { label: string; href?: string };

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
  "/janus": "Janus", "/my-work": "My Work", "/workspaces": "Workspaces", "/archive": "Archive", "/projects-tasks": "Projects & Tasks", "/chat": "Chat", "/setup": "Setup", "/settings": "Settings", "/ai-employees": "AI employees", "/calendar": "Calendar",
  "/pages": "Pages & guides", "/guides": "Hosted guide", "/cases": "Cases", "/outside-access": "Outside access", "/command-center": "Episode Command Center", "/reports": "Dashboards & reporting", "/help": "Help", "/role-guides": "Role guides", "/feedback": "Feedback",
};
/** What stands behind “?view=” in Setup and in Settings. The first is the one without an address of its own. */
export const VIEW_NAMES: Record<string, Record<string, string>> = {
  "/setup": { overview: "Overview", new: "New episode", idea: "Evaluate an idea", ai: "Train an AI employee", responsibilities: "Responsibilities", scope: "Episode scope", budget: "Budget & cash flow", tasks: "Task generator", figma: "Figma templates", documents: "Documents & templates" },
  "/settings": { workspace: "Workspace defaults", users: "Users", teams: "Teams", roles: "Roles & permissions", emails: "Lifecycle emails", outbox: "Local outbox", integrations: "Integrations & APIs", mcp: "AI & MCP", knowledge: "Company knowledge", history: "Change history" },
};

/** The last one is the screen itself, so it has no address. `open` is the page, event or guide that is open on it. */
export function crumbsFor(path: string, view = "", open = ""): Crumb[] {
  if (path === "/portal") return [{ label: "My portal" }];
  const home: Crumb = { label: "Company Home", href: "/" }, module = MODULES.find(([, screens]) => screens.some(([, p]) => p === path));
  const name = module ? module[1].find(([, p]) => p === path)![0] : SINGLE[path], inside = open || (view && Object.hasOwn(VIEW_NAMES[path] ?? {}, view) ? VIEW_NAMES[path][view] : "");
  if (!name) return [{ label: home.label, ...(path === "/" ? {} : { href: "/" }) }];
  const first = module?.[1][0][1];
  return [home, ...(module ? [first === path ? { label: module[0] } : { label: module[0], href: first }] : []), { label: name, ...(inside ? { href: path } : {}) }, ...(inside ? [{ label: inside }] : [])];
}
