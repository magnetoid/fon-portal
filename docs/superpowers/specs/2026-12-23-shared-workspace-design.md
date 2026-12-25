# Shared workspace

Workspaces, Calendar, Pages & guides, Chat and record search. Rules live in `src/data/shared.ts`, `modules.ts` and `search.ts`; `shared-store.ts` saves dates, pages and messages in the browser.

Decisions
- A module page lists its functions from the permission list and its department's open tasks. A function without a screen says so.
- The calendar shows episode dates, holds, milestones and deadlines together. A deadline opens the work record; it is not a second copy. The same month view is the fifth view in Projects & Tasks.
- A page is a list of blocks that keep their ids when moved. Links and images accept https addresses only.
- Printing uses a separate plain copy with the time of the last change. "Save as PDF" is the browser's own.
- Chat keeps one draft per room and per thread. A mention needs the person's whole name.
- A comment belongs to the whole page or to one block, and follows the block when it moves. If the block is deleted, the comment stays with the words it was about. A reply opens a resolved comment again. Comments are not printed. Activity shows those that name you or answer you.
- Search lists screens first, then work, pages, documents and people. It hides what the previewed role cannot open. This is display only, not access control.

Not here yet: other people's messages, email, notifications, file uploads, Figma previews inside pages, sharing a page.
