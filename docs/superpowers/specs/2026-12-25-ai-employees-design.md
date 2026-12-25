# AI employees (S07)

Front end on sample data, after pages 23 to 25 and 73 of the guide and the Figma prototype.

## Decisions

- **No AI model is connected, and the screens say so.** People ask the test questions and type in the answers. Drafts come from portal records by fixed rules. Cost is shown as "Not measured", never as zero.
- **Thirteen fixed roles** with their tasks, the records they may read and what they may never do. The forbidden list cannot be switched off.
- **One version in use per role and place** (the company or one episode). Work, knowledge and drafts of another episode are never offered.
- **Training makes the next version.** The version in use does not change until a person releases the new one.
- **A test result belongs to one exact setup**, including the knowledge versions. After any change it reads "Test again".
- **Seven kinds of test are needed**, among them a missing fact, sources that disagree, removed access and a draft from another episode. One thing that must not happen blocks the release, whatever the pass mark. So does a wrong answer about access or another episode. A result worse than the version in use needs a written reason.
- **Every release starts in preview.** After a person found three drafts usable, somebody with the Approve right may let it suggest tasks. Three is our choice.
- **A draft is not a result.** A person marks it usable, corrects it, or says it is wrong. A task is added only on confirmation, after a new check that the work still waits, and only once per item.
- **"Must not happen" pauses the role at once.** That version cannot start again or come back.
- **Going back restores the older version exactly**, with the rights it had. Open work of the other version goes to the person responsible, so it cannot be used later.
- **No owner, two owners or withdrawn knowledge** means a person takes over. The assistant does not choose.
- **Roles that write for the public** (Growth, Customer Service, PR) may know only public, cleared records and tone examples.
- **What people see follows their own rights.** Work from Finance is hidden from somebody who cannot open Finance.

## Screens

`/ai-employees` with Overview, Work, Tests, Versions and Train for every role, and Results for all. Setup, Train an AI employee shows the same training. My Work, the menu count and the assistant list what waits for a person.

## Later, with the database and services

Real models and test runs, cost, time and run records, checks on the server, one owner who signs in and decides, and a check that the person who releases is the one responsible.
