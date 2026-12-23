# FoN portal: Settings

The owner asked for the front end first; login and database come later. Sources: guide pages 02.05, 02.08, 02.10, 06.04 and the Figma Settings screens.

**In scope.** Workspace defaults, Users, Teams, Roles & permissions, Lifecycle emails, Local outbox, Integrations & APIs, Company knowledge. Each has its own link, `/settings?view=…`.

**Approach.** Same as Projects & Tasks: rules as plain functions in `src/data/settings.ts`, records saved in this browser. The alternative, a form per screen with no shared rules, would leave the permission and email rules untested.

## Builder's calls
- Permissions: 12 modules down, five areas across. A cell opens Read, Edit, Approve, Share and Financial details. Order of precedence: person, then role in that episode, then role preset. Without Read, nothing else applies. Full access is locked so nobody can be shut out. Changes are listed before they are saved.
- Which area a function sits in is our reading; the guide does not list it.
- Nothing is sent. The outbox only simulates delivery, and only messages queued as a test from an email rule appear there.
- Integrations hold where a secret is stored, never the secret. "Configured" is shown apart from "connected", and nothing is connected.
- Knowledge: the public lookup sees only released text that is cleared for public use. Edits stay a draft until released.

**Not in scope.** Real access control, invitations, sending, connections, AI answers. Task owners stay the fixed sample list until login exists.
