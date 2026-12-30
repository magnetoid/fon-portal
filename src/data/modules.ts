/** Which department's work belongs to each module, and which of its functions have a screen. */
import { accessOf } from "./me";
import { FUNCTIONS, MODULE_NAMES, type Grants } from "./settings";
import type { Department } from "./work";

export const MODULE_DEPARTMENT: Record<string, Department> = {
  "Creative & Content": "Creative", "Marketing & CRM": "Marketing", Artists: "Artists", Production: "Production", "Commercial & Partners": "Commercial", Finance: "Finance",
  Merchandise: "Merchandise", People: "People", Intelligence: "Digital", Procurement: "Finance", "Asset Library": "Creative", "Media Library": "Creative",
};
export const FUNCTION_SCREENS: Record<string, string> = {
  "Creative production": "/creative-production",
  "Episode DNA": "/episode-dna",
  "Reference bank": "/references",
  Moodboard: "/moodboard",
  "Media & assets": "/media-library",
  "Hosted guide": "/guides",
  "Creative direction": "/creative-direction",
  "Creative learning": "/creative-learning",
  "Asset Library": "/asset-library",
  "Media Library": "/media-library",
  "Catalog, stock & orders": "/merchandise",
  "Budgets, cash & settlements": "/finance",
  "People & organisation": "/directory",
  "Crew & freelancers": "/crew",
  "My profile": "/profile",
  "Contracts & onboarding": "/onboarding",
  "Production overview": "/production",
  "Stage scheduling": "/schedule",
  "Show day": "/show-day",
  "Readiness & documents": "/readiness",
  "Vendors & venue": "/venue",
  "Accreditation planning": "/accreditation",
  Bookings: "/bookings",
  Offers: "/offers",
  Advancing: "/advancing",
  "Artist approvals": "/artist-approvals",
  "Visual production / LIVUALS": "/visuals",
  Purchases: "/purchases",
  "Sponsor pipeline": "/sponsors",
  "Sponsorship proposals": "/proposals",
  "Sponsorship fulfilment": "/fulfilment",
  "Partners & Local Heroes": "/partners",
  "Forms, consent & access": "/forms",
  Performance: "/performance",
  "Customer journey": "/customer-journey",
  "Audience CRM": "/audience",
  "Automated journeys": "/journeys",
  "Campaign drafts": "/campaigns",
  "Posts & calendar": "/posts",
  "Ads & decisions": "/ads",
  "Promoter & creator links": "/promoters",
  Attribution: "/attribution",
  "Ticket sales": "/tickets",
  "Customer service": "/service",
  "PR workspace": "/press",
  "Website CMS": "/website-cms",
  "Dashboards & reporting": "/reports",
  Integrations: "/settings?view=integrations",
};
/** The functions a screen belongs to. None when the screen is for everybody. */
export const functionsOf = (href: string) => Object.keys(FUNCTION_SCREENS).filter((name) => FUNCTION_SCREENS[name] === href);
/** Preview only: the modules and functions a role may read in one place. */
export const functionsFor = (grants: Grants, scope: string, roleId: string) => FUNCTIONS.filter((fn) => accessOf(grants, scope, roleId, fn, "read").allowed);
export const modulesFor = (grants: Grants, scope: string, roleId: string) => {
  const open = functionsFor(grants, scope, roleId);
  return MODULE_NAMES.filter((m) => open.some((fn) => fn.module === m));
};
