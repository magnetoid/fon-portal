# FoN Portal

The Freaks of Nature portal. So far: the dashboard (Company Home, side menu, top bar), on sample data.

    npm install
    npm run dev        # http://localhost:3000
    npm test
    npm run typecheck

- Sample content and display rules: `src/data/dashboard.ts`
- Design note: `docs/superpowers/specs/2026-12-23-dashboard-design.md`

There is no login. The role switcher only previews what a role sees and protects nothing, so keep real company data out until login exists.
