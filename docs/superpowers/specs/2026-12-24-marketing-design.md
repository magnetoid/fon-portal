# Marketing & CRM (M02)

Front end on sample data, after pages 29, 30 and 65 to 77 of the guide.

## Decisions

- **The portal publishes and sends nothing.** People publish by hand and write down what happened. A send list is a file, made after every permission was asked again.
- **"Nobody is sure" is a state of its own.** Such a post cannot be tried again until somebody looked at the account, so nothing goes out twice.
- **An issued link never changes.** It keeps the exact file version, page and campaign. Other work is a new variant with its own link.
- **One place refuses.** Before a post is scheduled or a link is issued, the same rule checks the page of the event, the file and its permission on that day, and artists who are not public yet. It is asked again each time the post is shown.
- **All events share the post calendar**, because they share accounts. Posts within half an hour on one account are marked.
- **"No data" is not zero.** A report may leave a figure empty. A newer report replaces the same ad and day only.
- **Attribution and commission are two questions.** Attribution shares the value of an order between known steps and always adds up to Finance. Commission pays one promoter: a valid code first, then the last promoter link within seven days. Equal claims wait for a person.
- **Rates belong to the signed terms.** One version has a usual rate and other rates for a code, a ticket type or both. The closest one wins: both, then the code, then the type. An order whose ticket type is missing earns nothing while the type changes the rate, and the screen says so. The rate is never guessed.
- **Commission is worked out from the orders**, so a refund lowers it once. Finance may pay only the approved part, and shows what to recover.
- **Each address keeps its own permissions**, also after two addresses are joined into one person. The newest withdrawal counts for all of them. Nothing is joined by itself.
- **Journeys are tried with an invented person.** Buying ends the reminders. Another channel is used only when the first cannot reach the person, never to get around a "no".
- **The visitor assistant reads only released public facts.** Refunds, missing orders, safety and unknown questions go to a person, and after that the assistant stays out.
- **Press contacts are not an audience.** A release needs confirmed facts, and a changed fact shows who has the old version. Copies of an article count as one story.
- Amounts need the Financial details right. Spending more needs the Approve right.

## Screens

`/performance`, `/customer-journey`, `/audience`, `/journeys`, `/campaigns` with messages, `/posts`, `/ads`, `/promoters`, `/attribution`, `/tickets`, `/service` and `/press`.

## Later, with accounts and the database

Publishing and sending, connections to social networks, ad accounts, ticket shops and inboxes, Tag Manager with the consent banner, results sent back to ad platforms, and writing help.
