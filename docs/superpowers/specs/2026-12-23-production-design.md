# Production

Six screens: Production overview, Stage scheduling, Show day, Readiness & documents, Vendors & venue, Accreditation planning. They work in one episode at a time.

Decisions
- The time of a set lives in its booking. The timetable reads it and adds the person, the changeover and shared equipment. Crew shifts are read from People.
- A day ends at six in the morning, so a set at 00:30 belongs to the evening before. Times are venue times.
- Two agreed things on one stage, or anything after the curfew, stop a release. One person or one device in two places is a warning.
- A set on hold is shown with a dashed edge and is never released. Its name shows only to people who may read bookings.
- A release is a copy that never changes, with its differences listed. Show day, and everybody who only reads, use the last release. People whose items changed are asked to read it.
- A release can be saved as one file that opens without a network.
- Control of the show day passes only when the next person takes it. Open incidents of the earlier person go along.
- A sent document does not clear a requirement. A reviewed one does, if it covers the event. A replacement in review does not remove the earlier valid document.
- A yes for an opening stops counting when one of its documents ends or changes.
- One plot has one trader at a time, after agreed terms. The fee is the rent plus the larger of the minimum and the share. Expenses are never taken off.
- An approved pass keeps the zones it was approved for. A file for the provider holds only what changed. Nothing counts as accepted before the provider says so.
- Passes hold a name and a role only. Identity documents stay with the provider.

Not here yet: sent notices, the accreditation provider, scans, charging traders in Finance, public timetable on the website.

## Without a network

- **The Show day screen is kept on the device.** A worker (`public/sw.js`) saves that page and its files when the portal is open, and serves them only when the network does not answer. Other pages get a short "No network" page with a link to Show day. The public website is left alone.
- **A copy is whole or it is the earlier one.** The page goes into the store last, after every file it needs.
- **The age is always visible.** Without a network the screen says when the device was last in touch and which version of the timetable it shows.
- **One person writes down what changes**: the one in control. Nobody else can log.
- **Each change is settled once, with the network back**: "It is released" works only when a timetable was released after the change, so everybody hears of it from one place. "Not needed" wants a reason.
- The worker runs only in the built portal, not in development.

Later, with the database: a queue for incidents and acknowledgements made without a network, so they arrive once, and the same kept copy for the timetable of artists and crew.

## Site map

- **The map is drawn from the tables.** A shape only points at a plot or an accreditation zone by its id. Moving or resizing it changes the coordinates and nothing else, so the plot stays the same plot. What is not in the tables cannot be drawn.
- **A sheet of 100 by 60 squares.** Shapes sit on whole squares, stay inside the sheet and are at least 4 squares each way. It is a plan of where things stand, not a survey to scale.
- **The working map changes freely; a revision is frozen.** A revision keeps the shapes and the names as they were that day, its number, who registered it and a note.
- **A revision is registered only when** every plot of the episode is on the map, no two plots overlap, something changed since the last one, and the note says what. Zones may overlap plots.
- **The panel says what changed since the last revision**, one line each: added, moved, resized, renamed, removed.
- **Moving works by drag, by the corner for size, and by the arrow keys** (Shift resizes). Each shape is a button with its name, holder, size and place in words. On a phone the drawing scrolls sideways.
- Rules are in `src/data/sitemap.ts`; `Production.maps` is optional, so earlier saved data stays valid.

Later: a background picture of the venue under the shapes, real measures, opening and teardown windows, occupancy and the named owner per plot, and sending a new revision to traders and the accreditation provider.
