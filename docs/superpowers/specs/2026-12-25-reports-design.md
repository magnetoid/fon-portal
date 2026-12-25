# Reports and Command Center (M09)

Front end on sample data, after pages 43, 44, 62, 65, 68, 69, 75, 76 and 94 of the guide and the Figma prototype.

## Decisions

- **One dictionary.** Every figure is defined once: what it counts, what it leaves out, its source, the person to ask and the version of the calculation. Screens only read it.
- **Figures come from the records of the modules.** Nothing is typed in or copied. A figure opens the records it is made of.
- **An order, a ticket, a scan and a person are four different things.** Scanning one ticket twice is two scans and one ticket used.
- **No data, nothing to measure, zero and hidden are different answers.** A gap is never shown as zero.
- **A source that was silent for 3 days is old**, and its figures read "Incomplete". A source that does not work keeps its last figures, marked the same way. Three days is our choice.
- **Amounts are in EUR at the rates of the event.** An amount without a rate is left out and named.
- **A difference is a goal that is not reached, or a source with a gap.** The portal shows which records changed and never claims to know why. A gap of 25% or more is "Important". That limit is our choice.
- **A difference becomes one task**, whoever makes the report and however often. It cannot be closed as fixed while it is still there. Accepting it needs the Approve right and a reason, and it comes back when its figures change.
- **A saved report never changes.** A correction is a new report that says what it corrects. Reports are compared only over the same period.
- **Rights are checked when a report is opened**, saved ones and CSV files included. Amounts need the right to financial details.
- **The Command Center keeps nothing.** It reads the same lists as My Work, so both always agree.

## Screens

`/reports` with Overview, Figures, Differences, Saved reports, What figures mean and Sources. `/command-center` for one event. My Work, the menu count and the assistant show regular reports that are due.

## Later, with the database and services

Real feeds from ticketing, ads and scanners, reports sent on a schedule, checks on the server, and saved reports that nobody can change outside the portal.
