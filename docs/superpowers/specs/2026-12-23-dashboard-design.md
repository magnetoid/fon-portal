# FoN portal: dashboard design

Approved in chat on 2026-12-23.

**Intent.** Start the Freaks of Nature portal with the dashboard only: the Company Home screen with its side menu and top bar. Sources: the Figma Make site (interaction reference) and the FoN Portal Development, Implementation and Testing Guide.

**Goals**
- Match the Figma Company Home at desktop sizes, with full keyboard use and visible focus.
- Keep all sample content in one file so Supabase can replace it later.

**Non-goals.** Other modules, external portals, public website, login, database, working Assistant, mobile design.

**Anti-goal.** Looking secure when it is not: the role switcher is a preview and protects nothing. No real company data goes in.

## Approaches
1. **Fresh Next.js build (chosen).** Clean, and grows into the platform in the guide.
2. Reuse the Figma export. About 100 scripts that depend on each other and save only in the browser; not worth it for one screen.

## Behaviour
- **Side menu:** Company Home, My Work (count badge), Workspaces, Projects & Tasks, Chat, Setup, Settings; AI employees at the bottom. Current page highlighted.
- **Top bar:** episode picker, search (Cmd/Ctrl+K), role switcher.
- **Episode picker:** a specific episode adds a "Last episode" tile and names that episode on the Command Center and Episode DNA tiles. "All operations" and "FON Global" have no such tile and fall back to Lis Be Freaks.
- **Role switcher:** Full access shows everything. Creative hides Setup, Settings and the developer help. Local Hero and the external roles show a "not built yet" message, as the reference leaves the staff workspace for them.
- **Search:** only destinations shown on the dashboard.
- **Links to unbuilt screens** open a "Not built yet" page. Unknown addresses are a 404.
- **Assistant button** is visible and disabled.

## Builder's calls
- The reference's menu on Company Home is white on light grey and hard to read. We use the readable colours its other pages use (#66616b; active #ac255e on #fbecf3).
- Temporary free font and text logo until Disrupt supplies Stolzl, the logo and licence confirmation.
