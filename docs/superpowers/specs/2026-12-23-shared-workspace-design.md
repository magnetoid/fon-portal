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

Not here yet: other people's messages, email, notifications, file uploads.

## Sharing a page outside

- **A reader gets a published copy, never the page being written.** Making a link publishes version 1. Later changes stay inside until somebody publishes them behind the same link, and the page says when the link is behind.
- **The terms of the link hold for every file on the page.** One use is chosen for the files, and each file is checked by the Media Library's own rule (`problemWith`): approved, permitted for that use, in its dates, not withdrawn, from this episode or the company. This runs at every opening, so a permission that ends closes the file too.
- **What is held back is named to staff only.** The reader sees neither the file nor its name. A picture from a plain address is held back as well, because no permission is on record. Written links are passed on as written; the other site decides who may open them.
- **Originals are given only when the link allows downloads.** Comments, episode and module are never shared.
- **A link has an audience, a last day and a history.** A switched-off link cannot be opened again. Deleting the page ends its links.
- **Who may share:** the Share right on a function of the page's module, in the page's episode. A page without a module follows any function the role may share.
- The reader's page is `/shared-page?link=PG-001`, without menus or search, and prints with its version and date. Rules are in `src/data/page-share.ts`.

With the server: an address with a secret in place of the readable code, the same checks on the server, and a copy button. Until then the address works only in this browser, so the screen offers "What they see" and no copying.

## Designs shown in place

- **A linked design, Google Drive file or PDF is shown inside the page.** The same preview is on the cards in Setup > Figma templates and in the brief of a creative task. Any other web page stays a link.
- **Everything is read from the pasted address:** the file, the frame, the version and the name. Nothing is stored twice, so the preview and the link cannot disagree. A block stores only its address, name and preview size (small, medium, large, link only).
- **Live or fixed is written above the preview.** Figma documents a fixed version in a frame for prototypes only. For other files with a version in the address, the portal says the preview may be newer.
- **The name and the way to open the file are always there.** Figma and Google do not tell the portal when they refuse somebody, so the screen does not claim to know. It says what an empty frame may mean, and after 15 seconds without an answer it says that nothing arrived.
- **A PDF from any site loads only after a click.** The browser's PDF reader does not start in a sandboxed frame, so that frame has none. Figma and Google frames are sandboxed.
- **On paper** a design is a caption: name, kind, live or fixed, and address.
- **Readers outside get the link, not the preview,** because no permission is on record for the picture in it.

Rules are in `src/data/embed.ts`. With the server: the real file name, a check of access, and a saved picture of the version for print.
