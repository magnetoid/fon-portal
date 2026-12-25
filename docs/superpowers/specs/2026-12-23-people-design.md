# People

Four screens: People & organisation, Crew & freelancers, Contracts & onboarding, My profile.

Decisions
- The company chart and each episode chart are separate. Moving a person changes no permission. Circles are refused, and an assistant cannot lead people.
- A person, a role and an application are three records. The same email is the same person. They can apply once for each role.
- Selecting a person takes one place, so the last place cannot be promised twice. Declining, withdrawing or ending an engagement frees it.
- An offer is never changed. A correction is a new version, and only the newest one can be answered.
- An accepted offer opens one crew case. The case refers to the offer and does not repeat the fee, because more people may read the case.
- Contracts & onboarding reads the crew cases. It keeps no state of its own.
- Reviews are staff only. `candidateView` picks the allowed fields one by one, and the external portal must draw only its result.
- Shift times are local times with a time zone, so a night shift is counted correctly when the clock changes. One person cannot have two shifts at once.
- Each shift has one hours record. A correction replaces it, so it cannot be paid twice. The export has approved hours only.
- Reading applications needs the edit right. Fees need the financial right. This is a preview, not access control.

Not here yet: the public job page, accounts, the badge photo, private identity documents, sent notices, interviews in the calendar.

## Profile photo

- **A person adds their own photo on My profile** and chooses the square that is kept. It shows wherever their initials stood: the chart, the team card and next to a name on tasks. Initials stay the fallback.
- **Only the chosen square is kept**, redrawn as a 256 pixel JPEG. Nothing else from the file comes along, so place, camera and date are gone.
- **Accepted:** JPEG, PNG or WebP up to 20 MB, at least 128 pixels each way. Zoom stops before the square would have to be stretched.
- **The crop works by drag, by the arrow keys and by a zoom slider.** The frame shows the circle colleagues will see.
- **The photo is saved by itself**, so unsaved details in the form stay as they are.
- Rules are in `src/data/photo.ts`; `Person.photo` is optional, so earlier saved people stay valid.

Later, with the database: photos move to file storage, and somebody with the right can replace or remove a colleague's photo. The badge photo for accreditation is a different, private picture and is not this one.
