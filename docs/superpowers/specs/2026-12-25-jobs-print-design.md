# Job pages, printing and problem reports

Front end on sample data, after pages 52 and 59 of the guide.

## Decisions

- **Only open roles are public.** A draft, a closed role and a wrong address all give the same page.
- **A job page shows fields picked one by one**, and never who decides or who applied. The contact on it is a text of its own.
- **What a visitor types stays in their browser** until they send it. Then the draft is removed and they get a number.
- **A second application from the same email is refused** without the name or the number of the first one.
- **Printing uses the browser.** A button marks one part of the page, opens what is folded and leaves the rest off the paper. The day of the timetable is printed as a list, because the grid is wider than paper.
- **An outside person can say what stops them** on one item. It becomes a step of the FoN person for that item, until somebody solves it or the item is sent.
- **The Local Hero confirms the arrival instructions too**, like crew, suppliers and artists.

## Screens

`/website/jobs` and `/website/jobs/<code>`. Print buttons: finance reports, settlements, saved reports, timetable, day sheets, arrival instructions, draft documents and the agreed scope of a partner. "Something stops me" is in `/portal` and in the preview inside a case.
