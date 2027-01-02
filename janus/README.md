# Janus in the portal

Janus answers people on the page **Janus** and in the small window “Assistant”. It is a program of its own ([magnetoid/Janus-Agent](https://github.com/magnetoid/Janus-Agent), portal mode) that runs beside the portal. It has no public address and no way into the database.

1. Somebody writes a message. The portal signs a pass for that person and that message (ES256, 5.5 minutes) and sends both to Janus.
2. Janus asks the AI model, and looks things up at `/api/janus/mcp` with the pass. The database answers as that person, for reading only. The pass stops working as soon as the answer is there.
3. What should change, Janus only prepares. The person sees every field and saves it or not. Then the portal saves it in their name, and the history says “… with Janus”.

Conversations are in the tables `janus_*`. Only the person who had them can read them. Janus keeps its own copy in its volume `fon-janus_data` to remember what was said; deleting a conversation in the portal deletes it there too. What Janus reads goes to the AI service that you choose.

## Set it up

Copy this folder to `/opt/fon-janus` on the server. There:

```bash
./manage.sh model
```

It asks for the AI service, the model and the key. The key stays in `/opt/fon-janus.env` on the server. Then:

```bash
./manage.sh up && ./manage.sh portal-env
```

Give the four settings in `/opt/fon-janus-portal.env` to the portal and start it again. Janus reads the list of tools from the portal when it starts, so the portal must be there first: run `docker compose restart` here after a version of the portal that changes the tools.

Last, somebody who runs the company switches it on in **Settings, AI & MCP**, with a limit for the month. Each person also has a limit per day: `JANUS_TOKENS_PER_DAY` in `/opt/fon-janus.env`, 2 million when missing.

## Newer versions

`Dockerfile` names one exact commit of Janus. Change it, run the checks (`supabase/server/check.sh`, they use the real Janus with a stand-in for the AI model), then `./manage.sh up`.
