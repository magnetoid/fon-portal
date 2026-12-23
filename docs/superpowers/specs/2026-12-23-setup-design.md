# Setup

Ten views under `/setup?view=…`. Rules live in `src/data/setup.ts`, `plan.ts` and `catalogue.ts`; `setup-store.ts` saves them in the browser.

Decisions
- Episodes are records. The top bar, front page, tasks, settings and search all read the same list. Drafts appear only in Setup.
- Only a name and a permanent ID are needed to create an episode. Everything open is listed.
- One work list (29 categories, 130 items) serves the episode scope, the responsibility matrix and the task generator. The demo's second list of 17 workflows is not used.
- Event sizes, days and dependencies in the list are our suggestions and need the owner's review.
- A generated task has an id made from the episode and the item, so a second run adds nothing. A moved event date only moves deadlines nobody changed.
- Work held by the venue or a partner is not selected by default.
- Unclear payment terms are never guessed: "after the event" stays without a day until someone sets it.
- A document keeps the wording and letterhead it started with.
- An AI employee can be marked ready for approval, never active.

Not here yet: PDF, signatures, a custom logo on the letterhead, partner access, running AI tests.
