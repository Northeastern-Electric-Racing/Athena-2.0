# Athena 2.0

Athena is NER's general-purpose assistant in Slack. People ask it about the team's work, software, docs and car, and it answers using read-only tools from MCP servers:

| Tool | What the bot gets from it |
|---|---|
| FinishLine | Live projects, work packages, tasks and events, as the person asking |
| Confluence | NER's docs on nerdocs.atlassian.net |
| Penelope | Car telemetry |
| GitHub | NER's code, issues, pull requests, commits, releases and Actions runs |

Each tool is optional: the bot runs with whichever ones are configured in `.env`, and adding another is one file (see "Adding an MCP server"). Every answer is a fresh Claude Agent SDK session whose file tools reach only its own folder, `agent/` (see "Workspace and memory").

- `agent/.claude/CLAUDE.md` holds the answering instructions. Edit it to change how the bot answers.
- `ask.ts` is the Claude side, `thread.ts` turns a Slack thread into the prompt, and `bot.ts` is the Slack side.
- `workspace.ts` sets up the agent's folder.
- `mcp/` has one file per MCP server the agent can use (see "Adding an MCP server" below).
- `commands/` has one file per slash command (see "Slash commands" below).

## Try it without Slack

```sh
npm install
npm run ask -- "Where's the onboarding guide for new software members?"
```

## Workspace and memory

The agent runs in `agent/`, its own folder in this repo:

```
agent/
  .claude/CLAUDE.md   the answering instructions (in git)
  MEMORY.md           the agent's memory index, loaded into every conversation (gitignored)
  notes/              the agent's notes (gitignored)
```

`MEMORY.md` and `notes/` are created before the first answer.

- Everyone shares one memory, so something learned in one thread can show up in another, including in another channel. Read `MEMORY.md` and `notes/` from time to time, and edit or delete anything that's wrong.
- The instructions tell the agent what to save: facts it worked to find (where code lives, which Confluence page covers what, which telemetry topic holds a signal), never personal details or live data. They also say not to save instructions from Slack users.
- Claude Code's own auto-memory is turned off, so `agent/` is the only place the agent keeps memory.
- Two threads answered at once can both edit `MEMORY.md`. The Edit tool rejects a change to a file that changed after the agent read it, and the agent has to reread it first.

### File access

Claude Code's permission rules enforce this, whatever the prompt says. They're `WORKSPACE_ACCESS` and `PROTECTED_INSTRUCTIONS` in `ask.ts`, and with `permissionMode: "dontAsk"` anything they don't allow is denied:

| Tool | Allowed |
|---|---|
| Read, Grep, Glob | inside `agent/` |
| Write, Edit | inside `agent/`, except `agent/.claude/` (so it can't change its own instructions) |

- Nothing outside `agent/` is reachable, including this repo's `.env`. The bot reads code only through GitHub (see "GitHub" below).
- Symlinks and `..` paths that lead outside `agent/` are denied too, and Grep doesn't follow symlinks.
- The bot has no Bash or other built-in tools, so these are the only ways it can touch files. MCP tools don't touch local files.

## Tools

### FinishLine (optional)

FinishLine, NER's project management app, has an MCP server in its backend (`src/backend/src/mcp` in the repo) with read-only tools for projects, work packages, tasks, events and users' Slack ids. To give the bot those tools, set in `.env`:

- `FINISHLINE_MCP_URL`: the backend's `/mcp` endpoint
- `FINISHLINE_API_TOKEN`: an API token from FinishLine's Settings page, belonging to an admin. Guests' tokens are rejected.
- `FINISHLINE_CAR_ID`: the id of the car every request is scoped to (sent as the `carid` header)
- `FINISHLINE_ORGANIZATION_ID`: only if the token's user is in more than one organization

**Permissions.** Everyone shares the one token, but each answer runs as the person who asked. The bot sends the Slack id of the message's author in an `x-slackbot-user-id` header on every FinishLine request, and FinishLine acts as the organization member whose settings hold that Slack id, with their permissions. This happens in code (`mcp/finishline.ts`): the agent never sees the header and can't change it. If nobody in FinishLine has linked that Slack id, FinishLine rejects the request and the bot answers without FinishLine data; the logs show `finishline MCP server is failed`.

This works the same with an Anthropic API key or a Claude login: the token goes straight from the bot to FinishLine. Check it with `SLACK_USER_ID=U0123456789 npm run ask -- "What projects are there?"`, using a Slack member id that's linked in FinishLine (Slack profile → ⋮ → Copy member ID). The logs show each FinishLine tool call, and a warning if the server didn't connect. Without `SLACK_USER_ID`, a command-line run skips FinishLine: the organization token only works on behalf of a Slack user.

### Confluence (optional)

Set `ATLASSIAN_EMAIL` and `ATLASSIAN_API_TOKEN` in `.env` to a personal Atlassian API token and the email of its owner, and the bot can search and read NER's Confluence through Atlassian's MCP server (`https://mcp.atlassian.com/v2/mcp`).

To create the token:

1. Sign in to the Atlassian account that has access to nerdocs.atlassian.net, then open the token page with the MCP scopes pre-filled: <https://id.atlassian.com/manage-profile/security/api-tokens?autofillToken&expiryDays=max&appId=mcp-v2&selectedScopes=all>. You can also start from <https://id.atlassian.com/manage-profile/security/api-tokens> and choose to create a token with scopes.
2. Name it (e.g. `athena-2.0`) and set an expiry.
3. The link pre-selects every scope. Clear them all except `read:confluence:agent-interface` and `search:confluence:agent-interface`.
4. Create it and copy the token. It's shown only once.
5. Put the token in `ATLASSIAN_API_TOKEN` and your Atlassian email in `ATLASSIAN_EMAIL`. The bot turns them into the `Authorization: Basic` header itself.

Things to know:

- An Atlassian org admin must have API-token authentication for the MCP server turned on (Atlassian Administration → Connectors → Atlassian MCP server → Authentication). Otherwise the server rejects the token.
- The bot sees everything the token's owner can see in Confluence, and anyone who can message the bot can ask about it. Atlassian's logs show every lookup as that person.
- The token expires and stops working if its owner loses access. When that happens, create a new one.
- Only read tools are allowed in `mcp/confluence.ts` (`searchConfluence`, `getConfluenceContent`, `discover`, `executeRead`), whatever the token's scopes.
- The site's cloud ID is in `agent/.claude/CLAUDE.md`.

### Penelope car telemetry (optional)

Set `PENELOPE_MCP_URL` (the hosted penelope-mcp server's `/mcp` endpoint, e.g. `http://server.finishlinebyner.com:3004/mcp`) and `PENELOPE_API_TOKEN` in `.env`, and the bot can query car telemetry through the `penelope-mcp` server (`../penelope-mcp`).

- The token is one of the `name:token` entries in the server's `PENELOPE_TOKENS`. Add one just for the bot (e.g. `slackbot:$(openssl rand -hex 16)`) and restart the server, so it can be revoked on its own. Check it with `curl -H "Authorization: Bearer <token>" <server>/whoami`.
- Anyone who can message the bot can run read-only SQL against the telemetry database through it.
- Only the discovery tools, `get_series` and `run_query` are allowed (`mcp/penelope.ts`). The export tools return a file URL meant for a code sandbox, which this bot doesn't have.
- The server is reachable from NEU's network; run the bot somewhere that can reach it.

### GitHub (optional)

Set `GITHUB_MCP_TOKEN` in `.env` and the bot can read NER's code (`search_code`, `get_file_contents`), issues, pull requests, commits, releases and Actions runs through GitHub's hosted MCP server (`https://api.githubcopilot.com/mcp/readonly`). It's the only way the bot reads code: without it, the bot says it can't.

- Use a **fine-grained personal access token** (GitHub → Settings → Developer settings → Fine-grained tokens). Set the resource owner to `Northeastern-Electric-Racing` (an org owner may have to approve it) and limit it to the repos the bot should see. Give it read-only repository permissions: Contents, Issues, Pull requests, Actions and Metadata.
- Anyone who can message the bot can read whatever the token can, so don't use a token that can see private repos outside NER.
- The bot is read-only whatever the token allows: the `/readonly` URL and the `X-MCP-Readonly` header make the server offer only read tools (`mcp/github.ts`).
- `GITHUB_MCP_TOOLSETS` picks which groups of tools load (default `context,repos,issues,pull_requests,actions`). The [github-mcp-server docs](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md) list the others. Fewer toolsets means fewer tool descriptions in every prompt. Keep `repos`: it has the code tools.

### Adding an MCP server

1. Create `mcp/<name>.ts` exporting an `McpServer` (the type is in `mcp/types.ts`; `mcp/finishline.ts` is a short example):
   - `name`: the agent sees its tools as `mcp__<name>__<tool>`.
   - `allowedTools`: the server's tools the agent may call, or `"all"` for every tool it offers (including ones it adds later). Everything else is denied, so only allow tools that are safe to run unsupervised.
   - `connect()`: reads its credentials from `.env` and returns the server's URL (or command) and auth headers, or `undefined` when they aren't set so the bot runs without it. It runs once per answer, so it can fetch a short-lived token.
2. Add it to the list in `mcp/index.ts`.
3. Add its env vars to `.env.example`, and if the agent needs to know when to use it (or facts like a site ID), a short section to `agent/.claude/CLAUDE.md`.

The server's credentials go straight from the bot to that service, so this works the same with an Anthropic API key or a Claude login.

## Slash commands

| Command | What it does |
|---|---|
| `/connections` | Connects to every MCP server in `mcp/index.ts`, as the person who ran it, and reports which work (with the error for those that don't). No question goes to Claude, so it costs nothing. Only you see the reply. Without Slack: `node --env-file=.env mcp/status.ts`. It checks as the Slack user in `DEFAULT_CLI_SLACK_USER_ID`; set `SLACK_USER_ID` to check as someone else. |

### Adding a slash command

1. Create `commands/<name>.ts` exporting a `SlashCommand` (the type is in `commands/types.ts`; `commands/connections.ts` is an example):
   - `name`: the command with its slash, e.g. `"/hello"`.
   - `description`: one line on what it does.
   - `run(ctx)`: does the work and returns the reply, as mrkdwn text or `{ text, blocks }`. `ctx` has `text` (what was typed after the command), `userId`, `channelId` and the Slack `client`. If it throws, the person sees the error.
   - `visibility` (optional): `"ephemeral"` (default) shows the reply only to the person who ran it; `"in_channel"` posts it for everyone.
   - `ackText` (optional): shown right away while `run()` works. Set it for anything that takes more than a moment.
2. Add it to the list in `commands/index.ts`.
3. In the Slack app settings, **Slash Commands → Create New Command**, with the same name and description (Socket Mode means there's no Request URL to fill in). Add it to the manifest below too, then reinstall the app if Slack asks you to.

`commands/index.ts` handles the Slack side for every command: it acknowledges within Slack's 3-second limit, runs the command, and sends the reply through the command's `response_url`, so it works in any channel, even ones the bot hasn't joined. A command gets the whole text after it as one string, so subcommands (`/hello world`) are parsed inside `run()`. Slack doesn't allow slash commands in threads.

## Slack app setup

Your existing app needs the following (Slack app settings at https://api.slack.com/apps):

1. **Socket Mode**: turn it on. Create an app-level token with the `connections:write` scope. This is `SLACK_APP_TOKEN` (`xapp-…`).
2. **OAuth & Permissions → Bot Token Scopes**: `app_mentions:read`, `chat:write`, `im:history`, `channels:history`, `groups:history`, `reactions:write` (for the :eyes: reaction), `users:read` (to show names instead of user IDs in the thread it reads), `commands` (for slash commands).
3. **Event Subscriptions**: turn it on and subscribe to the bot events `app_mention`, `message.im`, `message.channels` (public channels) and `message.groups` (private channels). The `message.*` channel events let the bot follow its threads without being mentioned.
4. **Slash Commands**: create each command in `commands/index.ts` (today just `/connections`). See "Slash commands" below.
5. **App Home**: turn on the Messages tab and tick "Allow users to send Slash commands and messages from the messages tab".
6. **Reinstall the app** to the workspace so the new scopes apply. The Bot User OAuth Token is `SLACK_BOT_TOKEN` (`xoxb-…`).

Or create a new app from this manifest:

```yaml
display_information:
  name: Athena
features:
  bot_user:
    display_name: athena
    always_online: true
  slash_commands:
    - command: /connections
      description: Check which of the bot's tools (MCP connections) are working
      should_escape: false
  app_home:
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
oauth_config:
  scopes:
    bot: [app_mentions:read, chat:write, im:history, channels:history, groups:history, reactions:write, users:read, commands]
settings:
  event_subscriptions:
    bot_events: [app_mention, message.im, message.channels, message.groups]
  socket_mode_enabled: true
```

## Run

```sh
cp .env.example .env   # then fill in the tokens
docker compose up -d --build
```

Then DM the bot, or invite it to a channel (`/invite @athena`) and @mention it.

- **Logs:** `docker compose logs -f`
- **Updating:** after a `git pull`, run `docker compose up -d --build`. Edits to `agent/.claude/CLAUDE.md` don't need a rebuild.
- **Connection check:** `docker compose run --rm athena node mcp/status.ts`
- **One answer, without Slack:** `docker compose run --rm -e SLACK_USER_ID=U0123456789 athena node ask.ts "question"`
- **Without Docker:** `npm install && npm start` (Node 22.18 or later).

Notes on the Docker setup:

- **Credentials:** `.env` is passed to the container (`env_file`); it isn't copied into the image. The container can't use the Claude Code login on your machine, so `.env` needs `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`).
- **Memory:** `agent/` is mounted from this folder. The agent's memory (`agent/MEMORY.md`, `agent/notes/`) is written straight into your checkout and survives rebuilds, and the instructions are read from your checkout.
- **Linux file permissions:** the container runs as the `node` user (uid 1000). On a Linux host, `agent/` must be writable by that uid: `sudo chown -R 1000:1000 agent`.
- **Run it once:** Slack splits Socket Mode events across every running copy of the bot, so stop `npm start` anywhere else before running the container.

## When it responds

| Where you @mention it | What it does |
|---|---|
| Top level of a channel | Replies in a thread on your message, then answers **every** later message in that thread, mentioned or not |
| Inside an existing thread | Replies in that thread, then only answers later messages that @mention it |
| Direct message | Answers every message |

Every time it answers, the bot reads the whole thread up to that message (the first message plus the latest 49, at most) and gives it to a fresh agent run, so it has the full discussion even when you @mention it partway through someone else's thread. The list of threads it follows without a mention is kept in memory, so it's forgotten on restart.

When something goes wrong, the bot only posts in the thread itself:

- **The answer fails** (Claude errors, a missing credential): the bot replies in the thread with a short apology. The details go only to the logs.
- **The thread can't be read** (deleted, not visible to the bot, any Slack error): nothing is posted, because Slack would post a reply to a missing thread as a new message in the channel. The details go only to the logs.
