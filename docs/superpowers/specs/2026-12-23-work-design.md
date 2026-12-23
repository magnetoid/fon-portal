# FoN portal: Projects & Tasks and My Work

The owner agreed to start here on 2026-12-23. Sources: guide pages 02.01 and 02.02, and the Figma screens.

**Intent.** Staff see and change their work. One record sits behind every view, so an edit in one screen shows in all of them.

**In scope**
- Projects & Tasks: Board, List, Table and Timeline; Projects or Tasks; My work; Awaiting review; search; filters for department, status and owner; sort.
- My Work: "Waiting on me" and "Ready to start", due-date and owner filters, search, completed work, details beside the list.
- Record page: opens over the screen from its own link; title, status, owner, priority, due date, brief, comments, action items and document links edited in place. Enter or leaving the field saves; Escape restores.
- New project, new task and new work request.

**Not in scope.** Deliverables, custom grouping, saved views, @mentions, file uploads, content blocks, several assignees, start dates, edit conflicts between users.

## Approaches
1. **One small store in the browser (chosen).** Pure rules in `src/data/work.ts`; `src/data/work-store.ts` keeps the records and saves them in localStorage. The database later replaces the store file only.
2. State inside each screen: simpler, but the two screens would disagree.
3. Supabase now: right in the end, but it needs an account Disrupt owns.

## Builder's calls
- One status list: Requests, Backlog, In progress, Blocked, Pending approval, Done. Figma names the same states differently on each screen. The Blocked column appears only when something is blocked.
- "Waiting on me" is my work in progress, blocked or pending approval. "Ready to start" is my requests and backlog.
- The top bar's episode picker filters both screens; Figma's second picker is dropped. "FON Global" means company-level work.
- With no login, the signed-in person is a sample: the Creative lead. My Work opens on that person's tasks.
- The menu badge counts what is waiting on that person in the chosen episode.
