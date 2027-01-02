# Supabase

Staff sign-in and the database side of staff access. **The portal asks for a sign-in only where `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are set.** Without them it is open, as before.

People, events, projects, tasks, comments, workspace defaults, teams, lifecycle emails, integrations, company knowledge, feedback, pages with their comments, calendar dates, staff chat, cases, bookings, artist approvals, screens and cues, suppliers, purchases, orders, hiring and crew, production and show day, partners, sponsors, the portals of people outside, marketing, visitors' consent, service, finance and merchandise are in the database. Everything from cases on is read and written only through `my_business()` and `save_business()`: they leave out amounts, contracts and travel for people without that right, and keep what somebody could not see when that person changes the rest. Whoever reads Budgets with Financial details also gets the agreed amounts of the other sections, because the ledger has to be complete; contacts, talks and documents are left out of those. Payments, sales, till lines and stock are counted once, also when two people save in the same moment. A direct message can be read only by the two people in it, not by administrators; whoever runs the server can still read the database itself. Administrators add people and change rights under Users and Roles in Settings; the link to set a password still comes from `manage.sh invite`. Everything else is still saved only in the browser, beside the same sample data for everybody, so keep other real company data out for now. Samples and drafts never go to the database.

- `migrations/`: people, events, memberships, rights, and a history of every change to them. `private.has_right(scope, function, right)` is the one question that the policies of all later tables ask.
- `tests/`: signs in as real people and checks what each of them can reach. One test compares the rights with `accessFor` in `src/data/settings.ts`, so the two cannot drift apart. `test-only.sql` goes only into the test database.
- `server/`: a throwaway Supabase for the tests. It keeps no data between runs.
- `server/live/`: the permanent Supabase on our own server.

## The permanent Supabase

It lives in `/opt/fon-supabase` on the server as the Docker project `fon-supabase`. It has no public address and no ports. Only its gateway is also on the network of the portal (`PORTAL_NETWORK` in `/opt/fon-supabase.env`), as `fon-supabase`; the database, sign-in and API services stay on a sealed network. The browser never reaches any of it. On the server:

    cd /opt/fon-supabase/server/live
    ./manage.sh up                                  # start, and add new migrations
    ./manage.sh invite name@example.com "Name"      # print a link to set a password; add "admin" for an administrator
    ./manage.sh backup                              # a copy now; one is made every night too
    ./manage.sh test-restore                        # put the newest copy into an empty database and compare
    ./manage.sh portal-env                          # write the settings of the portal to a file

Nothing sends email yet, so give the link to the person yourself. It works once, for one day. The same command makes a new link for a forgotten password. An administrator can also make both in the portal, under Settings, Users: that needs `SUPABASE_OUTSIDE_KEY`, and the database keeps only the hash of the link.

### Agents (MCP)

Agents work over MCP at `/api/mcp` with a key that somebody made under Settings, Integrations & APIs. The portal's server sends the hash of the key with `SUPABASE_OUTSIDE_KEY`, and `public.begin_request`, which PostgREST runs before every request (`PGRST_DB_PRE_REQUEST`), turns that one request into the person behind the key. It opens only the places named there, never counts a right to approve or share, and makes the request read-only for a key that only reads. A new tool that needs another table or function has to add it to that list.

To send changes there: `rsync -az --no-owner --no-group --exclude tests supabase/ <ssh name>:/opt/fon-supabase/`, then `./manage.sh up`. Do this before a new version of the portal goes live: the portal asks for what the newest migration adds.

Secrets are in `/opt/fon-supabase.env`, for root only. Copies are in `/opt/fon-supabase-backups`, for 14 days. They are on the same disk as the database, so they do not help when the server is lost. That is what the copy in Cloudflare R2 is for:

    ./offsite.sh setup                             # once: asks for the bucket and its key, and starts the nightly copy
    ./offsite.sh send                              # a copy to R2 now
    ./offsite.sh test-restore                      # fetch the newest copy from R2, restore it into an empty database and compare
    ./offsite.sh restore-files /some/empty/folder  # fetch the uploaded files from R2 and compare each with the database
    ./offsite.sh alerts to@example.com from@example.com   # an email when a nightly copy fails, and one now as a test
    systemctl status fon-offsite.service           # did the last night go well

Every copy is encrypted before it leaves the server. The passphrase is in `/opt/fon-supabase-offsite.env`, for root only. **Keep it in a password manager too: without it the copies cannot be opened.** To open one by hand: `gpg --decrypt fon-....dump.gpg > fon.dump`. The bucket itself decides how long copies stay: nothing can be changed or removed for 30 days, and copies of the database (names that start with `fon-`) go after 90 days. Uploaded files (`files/`) are sent once, so **the 90 days must never cover `files/`**. An alert needs the server to be running: nobody is told when the whole server is down.

To switch sign-in on for a portal: give its container the settings from `portal-env`. The address of the visitor is used to slow down password guessing: it is the last one in `X-Forwarded-For`, or in the header named in `VISITOR_ADDRESS_HEADER`. Use the second where two web servers stand in front of the portal, and let the first one set that header. Remove the two settings to switch sign-in off.

## People outside FoN

They are in the sign-in service with a mark (`guest`) that only the database sets, and never in `people`, so nothing for staff opens for them. The portal's server asks for their records with a key of its own, `SUPABASE_OUTSIDE_KEY`, which can only call the `outside_` functions. **Treat it like a password. Without it no outside portal opens; the rest works.** Each answer is checked twice: the portal runs the same rule as the staff screens, and `outside_save` checks again whose record it is and which parts of it may change.

Staff make a personal link under Outside access and send it themselves. It works once, with the right email only, until the invitation ends; a link for a new password works one day. The database keeps only the hash of a link. History names the person outside in `record_changes.outsider`.

## Uploaded files

The bytes are in one private folder of the portal's server, named in `FILES_DIR`. **On the live platform that folder must be a volume (`/data`), or every new version of the portal starts without the files.** Without the setting nobody can upload, and pasted links work as before. The database has the list (`files`) and which records have the address of a file (`file_uses`, kept by triggers). Whoever may read the address in a record may open the file, asked anew each time; before that only the person who uploaded it. Limits: 200 MB a file, 1 GB for each person outside, 2 GB for each request for files, 10 GB in all.

The Media Library gives two kinds of links to people without an account: to look at chosen files, and to send files for one request. The secret stands after the `#` of the address, and the database keeps only its hash (`media_links`). A new address ends the old one. A link without download never gives out the original, only the small picture.

The copy of the database does not hold the files themselves. `./files.sh setup` on the server starts a nightly copy to `/opt/fon-supabase-backups/files` and compares each file with the database; `systemctl status fon-files.service` says how the last night went. It is on the same disk; `offsite.sh send` sends each new file to R2 as well. After a lost server, restore the database first and then the files. The same nightly run first deletes each CV from a job page that no application has after seven days.

## Personal data

Administrators look up, download and delete what the portal knows about one person in Settings, Personal data. Agents cannot, and nothing is deleted by itself. The rules are in `20270116010000_personal_data.sql`: applications, visitor conversations, outside sign-ins and uploads go; work, cases, bookings and history stay with "Deleted person 12" instead of the name; payments, settlements and costs stay as they are, and so does who signed an agreement.

`erasures` says what was deleted, with salted fingerprints instead of the name. Somebody who has this table and guesses an email can check the guess, so treat it as private too. The portal also writes each one to `erasures/` beside the uploaded files, because an older copy of the database does not know it. **After restoring an older copy, and before anybody uses it:**

    ./manage.sh repeat-erasures                    # deletes again what was deleted since that copy
    ./manage.sh repeat-erasures /folder/erasures   # with the files that offsite.sh restore-files fetched

Deleted uploads leave the server at once and its own copy the next night. R2 refuses to delete for 30 days, so `offsite.sh send` asks every night, and fails with an alert when one is still there after 35. Copies of the database disappear by age: 14 days here, 90 days in R2. Logs of Docker are not searched.

## Run the checks on a server

    FON_CHECK_HOST=<ssh name> supabase/server/check.sh        # everything
    FON_CHECK_HOST=<ssh name> supabase/server/check.sh db     # the database only
    FON_CHECK_HOST=<ssh name> supabase/server/check.sh app    # the portal's tests, types and build
    FON_CHECK_HOST=<ssh name> supabase/server/check.sh serve  # everything, then leave a portal with sign-in on port 3430 of the server itself

The server needs Docker, and an SSH key that already works. Only `/opt/fon-portal-checks`, `/opt/fon-portal-checks.env` and the Docker projects `fon-supabase-test` and `fon-supabase-test-2` are touched. The second one is another database, so that the suites can run at the same time.

## Rules

- A person has one record and one role per event. "Full access" is full access in that event. Only an administrator (`is_admin`) manages people and rights, and opens every event.
- A sign-in is joined to a person only by a confirmed email. Nobody can make an account alone, so switch off sign-ups in every real project too.
- The service key goes past every rule. Keep it on the server, never in the browser and never in this public repository.
- A new table: switch on row level security, take the default rights back from `anon` and `authenticated`, and ask `private.has_right` in every policy.
