# FoN Portal

The Freaks of Nature portal. So far, on sample data: the dashboard (Company Home, side menu, top bar), Projects & Tasks, My Work, Workspaces, Calendar, Pages & guides, Chat, Cases, People (organisation, crew, hiring, onboarding, My profile), Artists (bookings, offers, advancing, approvals, visuals), Production (overview, timetable, show day, readiness, vendors and venue, accreditation), Commercial & Partners (sponsor pipeline, proposals, fulfilment, partners, forms and consent), Procurement (purchases, suppliers), Finance (ledger, budget and cash, sales, partner settlements, closing), Merchandise (stock, products, transfers, sales and returns, counts and closing), Marketing & CRM (performance, customer journey, audience, journeys, campaigns and messages, posts, ads, promoters, attribution, ticket sales, visitor service, press), Creative & Content (production, Episode DNA, references, direction, moodboard, guides, learning), Asset Library, Media Library (files, shared links, contributions), portals for people outside FoN (Local Hero, crew, supplier, artist, partner, sponsor), the public website with its CMS (events, blog, Relive, archive, visitor chat), the workspace assistant and creative studio, AI employees, Dashboards & reporting with the Episode Command Center, Setup and Settings.

    npm install
    npm run dev        # http://localhost:3000
    npm test
    npm run typecheck

- Sample content and display rules: `src/data/dashboard.ts`
- Projects and tasks: sample and rules in `src/data/work.ts`. `src/data/work-store.ts` saves changes in the browser; the database will replace that file.
- Settings: rules in `src/data/settings.ts`, saved in the browser by `src/data/settings-store.ts`.
- Setup: rules in `src/data/setup.ts`, `plan.ts` (money) and `catalogue.ts` (work list), saved by `src/data/setup-store.ts`.
- Shared workspace: rules in `src/data/shared.ts`, `modules.ts` and `search.ts`, saved by `src/data/shared-store.ts`.
- Cases: rules in `src/data/cases.ts`, saved by `src/data/cases-store.ts`. `outsideView` decides what an outside party may see.
- People: the chart is in `src/data/people.ts`, hiring, shifts and hours in `src/data/hiring.ts`, both saved by `src/data/people-store.ts`. `candidateView` decides what a candidate may see.
- Artists: rules in `src/data/artists.ts`, saved by `src/data/artists-store.ts`. Agreed terms open an artist case, which holds the contract and the advancing. `artistView` decides what an artist or agent may see.
- Purchases: rules in `src/data/purchases.ts`, saved by `src/data/purchases-store.ts`. What may be paid is worked out from accepted quantities. `vendorView` decides what a supplier may see.
- Commercial & Partners: rules in `src/data/commercial.ts` (sponsors, proposals, deals, partner scope) and `src/data/consent.ts`, saved by `src/data/commercial-store.ts`. A won deal opens a case. `sponsorView` decides what a sponsor may see, and `mayReceive` whether a person may be messaged.
- Finance: `src/data/obligations.ts` reads what is owed from orders, bookings, crew, sponsors, traders and partner settlements and never copies it. Payments, sales, accepted budgets and closing reports are in `src/data/finance.ts`, kept by `src/data/finance-store.ts`; `src/data/shared-money.ts` says what is shared through the database. The plan itself stays in Setup.
- Merchandise: rules in `src/data/merchandise.ts`, saved by `src/data/merchandise-store.ts`. Stock is the sum of movements and is never typed in. Finance reads the till lines from here (`financeSales`) and stores none of them.
- Production: rules in `src/data/production.ts` (timetable, releases, show day), `src/data/readiness.ts` and `src/data/site.ts` (plots, passes), saved by `src/data/production-store.ts`. The time of a set is read from its booking, crew shifts from People.
- Media Library and Asset Library: rules in `src/data/media.ts`, saved by `src/data/media-store.ts`. A file has one record; shelves, tasks, pages, guides and links only point at it, and either follow the newest approved version or keep one. `shareView` and `intakeView` decide what outsiders may see.
- Creative & Content: rules in `src/data/creative.ts`, saved by `src/data/creative-store.ts`. Creative work is ordinary tasks with fixed ids. An issued guide is a frozen copy.
- Marketing & CRM: rules in `src/data/marketing.ts` (campaigns, posts, links, reports), `credit.ts` (attribution and commission), `audience.ts` (people, messages, journeys), `press.ts` and `service.ts`, saved by `src/data/marketing-store.ts`. Nothing is published or sent. `whyNot` is the one check before anybody gets a message, and `placementProblem` the one before anything goes out.
- Outside portals: rules in `src/data/portal.ts`, saved by `src/data/portal-store.ts`. An access joins one person to one record, and `portalView` is the only thing `/portal` draws. Staff manage it on `/outside-access`. What somebody outside may do is the table in `src/data/portal-actions.ts`. With sign-in on, people outside open `/welcome` with a personal link and work in `/my-portal`: `src/lib/outside.ts` draws the page and runs each answer on the server, so their browser never gets a whole record.
- Public website: rules in `src/data/website.ts`, saved by `src/data/website-store.ts`. Visitors see `/website`, staff edit it on `/website-cms`. `published` is the only way to a public page, and `problemOf` the one check before a release. The visitor chat answers from the same release (`factsOf`).
- Assistant: rules in `src/data/assistant.ts`, saved by `src/data/assistant-store.ts`. `useWorld` collects what the role may see, `replyTo` answers from it without an AI model, and `confirm` is the only place that writes.
- AI employees: rules in `src/data/ai.ts`, saved by `src/data/ai-store.ts`. `releaseProblem` is the one check before a version goes into use, and `addTask` the only place where its work becomes a record. No AI model is connected.
- Reports: every figure is defined once in `src/data/metrics.ts` and read from the records of the modules. Goals, differences and saved reports are in `src/data/reports.ts`, saved by `src/data/reports-store.ts`. `followUp` is the only place where a difference becomes a task. `/command-center` stores nothing.
- Supabase: staff sign-in, and the tables for people, events and rights. Sign-in is on only where its two settings are set. See `supabase/README.md`.
- Design notes: `docs/superpowers/specs/`

Sign-in only decides who may open the portal. The role switcher still previews what a role sees and protects nothing, and the screens save in the browser, so keep real company data out until the screens use the rights in the database.
