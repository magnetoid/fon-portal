# Merchandise (M07)

Front end on sample data, after pages 39 and 40 of the guide.

## Decisions

- **Stock is a sum.** Every change is a movement with a place, a condition, a document and a person. Nothing edits a number, and a mistake is an opposite movement.
- **A transfer has three moments.** Planned goods are kept, sent goods leave the first place, and only counted goods arrive. The rest stays "on the way" until somebody explains it, so nothing disappears between two places.
- **Damaged goods are apart.** They can be repaired or written off. Good stock cannot be written off in one step.
- **One entry for each document.** Delivery notes, accepted order lines and till lines count once. The same list can be sent again.
- **A till line is never refused for low stock**, because the goods are already gone. A place can therefore show less than zero, with a warning.
- **Unknown items and places** keep their value and wait for a match. One answer settles all waiting lines and later lists.
- **Returns belong to a sale**, and never exceed what was sold or paid.
- **A count freezes its moment.** The comparison is worked out again each time, so a late sale explains its own difference. A correction needs a reason, an owner and an approval.
- **Finance reads the sales from here.** They are not saved twice, and Finance refuses shop rows in its own import. Cash is a separate line there, because the stand holds it and not the card provider.
- **Products belong to the company, prices to an episode.** Old sales keep their price.
- Costs, takings and the value of stock need the Financial details right.

## Screens

`/merchandise` stock, `/products`, `/transfers`, `/stand-sales`, `/stock-counts` with closing.

## Later, with the database

A live till connection, barcode scanning, online orders with delivery, reports in Intelligence.
