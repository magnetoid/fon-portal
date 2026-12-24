# Portals for people outside FoN (S06)

Front end on sample data, after pages 36 and 51 to 61 of the guide.

## Decisions

- **One page, six roles.** `/portal` shows a Local Hero, candidate or crew member, supplier, artist or agent, partner or sponsor their own work. It has no staff menu, search or episode picker.
- **An access joins one person to one record** in one episode. A person with several gets a switch, and no page mixes two of them. Ending one leaves the others.
- **`portalView` is the only thing the page draws.** It joins the views each module already had (`outsideView`, `candidateView`, `artistView`, `vendorView`, `sponsorView`) and copies nothing. It should run on the server once there is a database.
- **A wrong, ended or unknown link gets the same answer**, so it never tells whether a record exists.
- **An invitation works once, for seven days, and only the newest one works.** A candidate can be invited only at the address from the application.
- **An agent may give somebody a part of the work**, such as travel without the money. An item that belongs to no part is seen only with full access. The count of accepted items is hidden then, because it covers the whole case.
- **"I have read it" belongs to one version.** A new text or a newly accepted venue plan asks everybody who comes to the site again. A plan that was sent back does not replace the accepted one.
- **Finished work can be read, but asks for nothing.** Staff get a reminder to end the access.
- **Crew applications are saved while they are written** and sent under the name and email of the access.
- Local Heroes see only build, opening and closing times. Artists may not be public yet, so their names stay out.

## Screens

`/portal`, and `/outside-access` for staff: people, invitations, parts, ending access, and arrival instructions with who confirmed them. Readiness shows the papers of the Local Hero. My Work shows what waits.

## Later, with login and the database

Accounts and passwords, invitation emails, real protection of every record and file, private uploads, signatures, and a delegate chosen by the agent instead of by FoN.
