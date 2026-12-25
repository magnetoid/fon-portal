# Finance (M06)

Front end on sample data. The guide asks for budgets, costs, instalments, settlements and closing.

## Decisions

- **One place for each amount.** `src/data/obligations.ts` reads orders and invoices, agreed bookings, accepted crew offers, sponsor payments, trader fees and approved settlements. Finance stores only what no other module knows: payments, extra costs and income, budget lines, days, rates, sales, payouts, accepted budgets and closings.
- **What may be paid now** follows the source: a matched invoice, a signed contract, approved hours, an approved cost. The rest is agreed but not payable.
- **Nothing is overwritten.** Payments, sales, accepted budgets, settlement versions and closed reports are only added. A mistake or returned money is a second entry below zero. A failed transfer is recorded and stays payable.
- **No double entries.** A bank reference, an invoice number of one supplier, a payout reference and a sales row each count once. A sales row with the same reference and other figures stops the whole list.
- **Ticket types are optional in a sales list.** A later list may add them to a known order, but never change them or its figures.
- **The plan stays in Setup.** Finance uses `evaluate` from `plan.ts` and keeps copies of accepted versions. An agreed cost on a budget line uses up the planned one, so the cash forecast counts it once.
- **Cash moves with the event** only for payments that are still open and tied to it.
- **Currencies stay as agreed.** EUR totals use one rate for each episode, entered by Finance. A missing rate is named, never guessed.
- **Payouts are not income.** Tax and provider fees are shown apart.
- **Partner shares** use the percentage of one agreement version. A refund after approval gives a new version, and money paid too much shows as money to recover.
- **Closing** needs every open point settled, or a reason and an owner. Reopening needs a reason, and the next closing is a new report.
- Every figure needs the Financial details right, not only Read.

## Screens

`/finance` ledger and one entry, `/budget` cash and comparison, `/sales`, `/settlements`, `/closing`.

## Later, with the database

Bank and accounting connections, automatic sales import, the PDF and workbook exports, server-side access checks.
