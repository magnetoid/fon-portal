# Toolkit & AI (S02)

Front end on sample data, after pages 21, 22, 74, 84 and 85 of the guide and the Figma prototype.

## Decisions

- **No AI model is connected, and every screen says so.** Answers come from portal records by fixed rules, so the same question gives the same answer. A model later replaces `replyTo` and keeps the rest.
- **The assistant has no list of its own.** What waits comes from the same steps as My Work, for the same role and episode (`useWorld`). `offerGap` asks the rules that send an artist offer, so the answer names the field that is really missing.
- **Another episode is never a candidate.** The open record decides the episode, then the top bar. Each role and episode has its own conversation, and every question keeps the page and record it was asked on.
- **A reply never changes anything.** It may hold one proposal: a task, one changed field of a task, a page or an idea. A person reads it, corrects it and confirms. `problemOf` checks it again at that moment: a duplicate, a record somebody changed meanwhile, or a missing right stops it and the conversation says that nothing was changed.
- **It never sends, publishes, signs, pays, approves or deletes.** It points to the page where a person does that.
- **Only knowledge the reader may open is searched.** Drafts are named as drafts. When a record is withdrawn, old answers that quoted it are hidden too.
- **Company knowledge has a kind, dates and a replacement.** A record outside its dates or replaced by another is not used. When two public records disagree, visitors get neither and a person answers. Earlier released versions stay readable.
- **Write, Research plan and Image concepts make notes, not results.** They sort confirmed facts from open ones, with the choices of Episode DNA. No picture is made and the internet is not searched, and the reply says so.
- **Model is how much an answer shows** until real models exist: one, four or twenty points. The conversation stays when it changes.
- **Dictation only fills the message box.** It uses the browser's own speech service, which may send sound to its maker, and the box says that. Without a microphone, typing works as before.
- **Unsent text stays**, also after a failure, another page or a reload.
- **Episode DNA is the creative studio**: steps on the left, ideas side by side, outputs with quantities, and one conversation of people and assistant. A draft becomes an idea when somebody saves it, and a choice only when somebody chooses it.

## Screens

The Assistant button on every staff page; Episode DNA; Settings, Company knowledge. People outside FoN and website visitors do not get this assistant.

## Later, with the database and services

Real models on the server, search in documents and Drive, reading attached files, pictures, source addresses from real research, spending limits, and rights checked on the server. The 13 AI employees are S07.
