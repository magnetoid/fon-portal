# Dashboard Implementation Plan

**Goal:** Company Home with side menu and top bar, on sample data.
**Architecture:** Next.js App Router. All content and rules are plain data and pure functions in `src/data/dashboard.ts`; one client context holds the selected episode and role.
**Tech stack:** Next.js, React, TypeScript, plain CSS, Vitest, Testing Library.
**Spec:** `docs/superpowers/specs/2026-12-23-dashboard-design.md`

## Global constraints
Dashboard only. No login, database or real data. Desktop first. No copied logo or Stolzl font files.

## Review focus
- Search with no match: says so, and Enter does nothing.
- Search text with odd case or spaces: still matches.
- Creative role: Setup and Settings missing from the menu **and** from search.
- Unknown address: 404, not "Not built yet".
- Every dashboard link leads to a real page.

## Tasks
- [x] **1. Data and rules.** `src/data/dashboard.ts`: `menuFor(role)`, `workspaceTiles(episodeId)`, `directoryTiles(episodeId)`, `searchItems(role, episodeId, query)`, `screenTitle(slug)`. Test: `tests/dashboard.test.ts`.
- [x] **2. Shell.** `src/components/{workspace,icon,side-menu,top-bar,search-dialog}.tsx`, `src/app/layout.tsx`, `globals.css`.
- [x] **3. Pages.** `src/app/page.tsx` (Company Home), `src/app/[slug]/page.tsx` (Not built yet). Test: `tests/shell.test.tsx`.
- [x] **4. Check.** Tests, type check, production build, side-by-side with Figma at 1440x900, keyboard run.
