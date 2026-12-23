# Artists

Five screens: Bookings, Offers, Advancing, Artist approvals, Visual production / LIVUALS.

Decisions
- The status of a booking is worked out, never typed in. A set is confirmed only while its signed contract is accepted, so a hold or an agreed offer cannot look confirmed.
- Two holds for the same stage and time are allowed, with different priorities. Two agreed sets are not.
- An offer is never changed. A new offer and a counteroffer are both new versions, and only the newest one can be answered. Moving the set before a deal withdraws the open offer.
- The booking team confirms the terms. That opens one artist case. The payment schedule is read from the agreed terms, so there is only one.
- The case refers to the offer and does not repeat the fee, because more people may read the case.
- Contract and advancing live in the case. Every part has its own state, so a new flight reopens only travel. Roles that can only read a case do not see contracts, travel, names or hospitality answers.
- The day sheet is built from the set and the accepted travel. When either changes, the sent version is shown as out of date.
- A booking and its case end together. An artist case with a booking is cancelled in the booking.
- An approval covers one file version, its channels, countries and dates. A new file or a wider use asks again.
- A visual cue is ready only when this file was tested on these screens. Changing either asks for a new test.
- `artistView` picks the allowed fields one by one: no notes, holds, drafts or other artists. The external portal must draw only its result.
- Fees, payments, letters and comments on offers need the financial right. This is a preview, not access control.

Not here yet: electronic signatures, the agent portal, sent notices, settlement in Finance, the stage schedule, permissions in the Media Library.
