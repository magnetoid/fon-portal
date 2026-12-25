# Setup

Ten views under `/setup?view=…`. Rules live in `src/data/setup.ts`, `plan.ts` and `catalogue.ts`; `setup-store.ts` saves them in the browser.

Decisions
- Episodes are records. The top bar, front page, tasks, settings and search all read the same list. Drafts appear only in Setup.
- The archive (`/archive`, rules in `src/data/archive.ts`) keeps past events apart from ideas that never opened. An archived episode keeps its records and its ID, leaves every list and choice, and its figures can only be read.
- Nothing goes there with unfinished business: a past event needs a date and a closed report, and no case may still be open with people outside. Open tasks may stay, after the person was told how many.
- A new episode can start from the setup of another. It takes the format, and by choice the list of work, the functions and the income shares. Never a name, date, place, person, partner, price, task or file.
- Only a name and a permanent ID are needed to create an episode. Everything open is listed.
- One work list (29 categories, 130 items) serves the episode scope, the responsibility matrix and the task generator. The demo's second list of 17 workflows is not used.
- Event sizes, days and dependencies in the list are our suggestions and need the owner's review.
- A generated task has an id made from the episode and the item, so a second run adds nothing. A moved event date only moves deadlines nobody changed.
- Work held by the venue or a partner is not selected by default.
- Unclear payment terms are never guessed: "after the event" stays without a day until someone sets it.
- A document keeps the wording and letterhead it started with.
- Training of an AI employee is described in `2026-12-25-ai-employees-design.md`.

Not here yet: PDF, signatures, a custom logo on the letterhead, partner access.
