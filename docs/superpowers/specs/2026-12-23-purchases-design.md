# Procurement

Two screens: Purchases and Suppliers.

Decisions
- One supplier record serves every episode. Prices and terms live in the purchase.
- An approval belongs to one version of the specification and one budget. Changing either asks again, and quotes for the old specification cannot be ordered.
- A quote is never changed. A correction is a new version, and an order names the version it came from.
- Quotes are compared before tax, with freight apart, in EUR at a rate entered by the buyer. Missing quantities, old specifications and late deliveries are shown, not hidden.
- One request can be split between suppliers. All its orders together stay inside the requested quantity and the approved budget.
- A changed order is a new version with its differences listed, and the supplier has to confirm it again.
- A delivery note and an invoice number count once. Damaged and rejected items open a problem by themselves.
- What may be paid is never typed in: accepted quantity, at the ordered price, minus what earlier invoices used. The rest is held.
- Closing a delivery problem does not release held money. That needs a credit note or an accepted delivery.
- `vendorView` picks the allowed fields one by one: no budget, reasons, or other suppliers. The external portal must draw only its result.
- Prices, invoices and approval of a purchase need the financial right. This is a preview, not access control.
- A purchase is not copied into a vendor case. The supplier page links to both.

Not here yet: the supplier portal, sent orders and notices, bank details, payments and settlement in Finance, stock movements for merchandise, budget lines from Setup.
