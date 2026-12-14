# Athena Slack bot

A Slack bot (Socket Mode) that answers questions about Northeastern Electric Racing using the Claude Agent SDK. `README.md` covers setup, Slack app config, every env var and how the bot behaves. Read the relevant section before changing behavior.

## Layout

- `bot.ts`: Slack events, deciding which messages get an answer, and one answer at a time per thread
- `thread.ts`: turns a Slack thread into the agent's prompt
- `ask.ts`: runs one Agent SDK session per answer
- `workspace.ts`: the agent's folder (`agent/`) and which instruction files it loads
- `mcp/`: one file per MCP server, listed in `mcp/index.ts`; `mcp/status.ts` checks connections
- `commands/`: one file per slash command, listed in `commands/index.ts`
- `agent/`: the bot's own workspace, where the SDK runs. It's not app code:
  - `agent/.claude/CLAUDE.md` is the bot's prompt
  - `agent/MEMORY.md` and `agent/notes/` are written by the bot at runtime and gitignored

## Commands

- `npm run typecheck`: the only automated check. Run it after every change.
- `node --env-file=.env mcp/status.ts`: checks each MCP server's connection without calling the model, so it's free. FinishLine only connects on behalf of a Slack user, so it checks as `DEFAULT_CLI_SLACK_USER_ID`; set `SLACK_USER_ID` to check as someone else.
- `npm run ask -- "question"`: one real answer, without Slack. It costs money, so for quick checks use `CLAUDE_MODEL=claude-haiku-5-5`. Leave out MCP servers you don't need by blanking their env vars, e.g. `ATLASSIAN_API_TOKEN= PENELOPE_MCP_URL=`.
- `npm start` runs the bot locally; `docker compose up -d --build` runs it in Docker (see "Run" in the README). In Docker, run the other commands with `docker compose run --rm athena node <file>`.

Node runs the `.ts` files directly (type stripping), so:

- no enums, namespaces or constructor parameter properties (`erasableSyntaxOnly`);
- relative imports include the `.ts` extension.

## Code style

- Readability first: descriptive names, small named helpers, and conditions pulled into named booleans.
- Comments only to explain why something non-obvious is the way it is, such as a security constraint or an SDK quirk. No comments that restate the code, no file headers, no JSDoc on self-explanatory fields.

## Security invariants

- **File access.** The agent's file tools reach only `agent/`, and it can't write `agent/.claude/`. Permission rules in `ask.ts` enforce this (`WORKSPACE_ACCESS`, `PROTECTED_INSTRUCTIONS`). Never add a bare `Read`, `Edit` or `Write` to `allowedTools`: a bare name allows every path. Its built-in tools are only Read, Grep, Glob, Write, Edit and ToolSearch. Adding Bash, WebFetch or similar would bypass the sandbox.
- **MCP tools.** Each server allows a list of tools; `"all"` is only for servers that are entirely read-only. `permissionMode: "dontAsk"` denies everything not allowed.
- **Who answers.** Each answer runs as the Slack user who wrote the message (`asker.slackUserId`, which FinishLine receives as a header). A message with no author gets no answer: never fall back to the token's own user.
- **Logs.** Log ids only: never message text (questions can be private) or MCP headers (they hold tokens).
- **Slack text.** Thread text is untrusted input. `thread.ts` frames it that way in the prompt.

## Changing the bot

- **How it answers:** edit `agent/.claude/CLAUDE.md`. The change applies from the next answer, without a restart.
- **New MCP server or slash command:** follow "Adding an MCP server" or "Adding a slash command" in the README.
- **Setup, env vars or behavior:** update `README.md` and `.env.example` in the same change.
