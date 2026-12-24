# Public website and its CMS (S09)

Front end on sample data, after pages 64, 66, 73, 74, 76 and 96 of the guide and the Figma prototype.

## Decisions

- **One site, many events.** Shared pages (Home, About us, Relive, site settings), one page for each event, articles, seasons and recordings. Every event has its own versions and its own ticket link.
- **Visitors see only a release.** A release is a frozen copy. `published` is the only way from a record to a public page, so a draft cannot leak through a page, the assistant or the download.
- **Putting an old version back makes a new one.** The history stays whole and the draft stays as it is. Pictures and names are checked again first.
- **`problemOf` is the one check before anything is public**: address, dates, links, picture permission and descriptions, and artists who are not announced. It also runs on pages that are already public, and My Work tells their owner.
- **A withdrawn picture disappears at once**, also from a public page. Visitors see a drawing instead.
- **The version of a picture is fixed at the release.** A newer file never changes a public page by itself.
- **The lineup of an event we run comes from the released timetable**, without artists who may not be named yet. The page does not follow the timetable by itself: staff take it over and publish. The card says when Setup or the timetable has something else.
- **Articles are written and approved in the PR workspace.** The CMS adds an address, a summary and a picture. A corrected fact there marks the public article.
- **An address cannot change after the first release**, because people may already use it.
- **The assistant reads the same release as the page.** Each event has its own thread, and a question on a shared page needs an event first. It answers only when the public facts cover more than half of the question. Everything else goes to a person, with the page and version the visitor was reading.
- **No ticket link means "Explore events". The countdown needs a real future date.** An event moves to the archive after its last day.
- **The film is silent, has a pause button and stays still for people who want less motion.** The picture is always under it.
- The public site and the portal share one app but not one frame (`src/components/frame.tsx`).

## Screens

`/website` with `events`, `events/<address>`, `relive`, `about`, `blog`, `blog/<address>` and `archive/season-<n>`. `/website-cms` for staff: website content, events, blog, archive.

## Stand-ins

The wordmark, the Freak Squad faces, all event names and all texts are invented. The real artwork, footage, copy and season 1 archive go in through the CMS and the Media Library.

## Later, with the database and services

Real publishing and cache, drafts that the server keeps private, page titles from the published names, a playable film file, chat for real visitors, consent, Tag Manager and measurement.
