import { query, type McpServerConfig, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { loadMcpServers } from "./mcp/index.ts";
import type { Asker } from "./mcp/types.ts";
import { INSTRUCTIONS_ABOVE_WORKSPACE, prepareWorkspace, WORKSPACE_PATH } from "./workspace.ts";

type AgentSession = ReturnType<typeof query>;

// Without ToolSearch every MCP tool definition is sent with every prompt (~47k tokens for GitHub and
// Confluence alone); with it the model loads them on demand.
const BUILTIN_TOOLS = ["Read", "Grep", "Glob", "Write", "Edit", "ToolSearch"];

// A leading "//" makes a permission rule's path absolute. Read rules also cover Grep and Glob, and Edit
// rules also cover Write. With dontAsk, anything these don't allow is denied.
const WORKSPACE_ACCESS = [`Read(/${WORKSPACE_PATH}/**)`, `Edit(/${WORKSPACE_PATH}/**)`, "ToolSearch"];
const PROTECTED_INSTRUCTIONS = [`Edit(/${WORKSPACE_PATH}/.claude/**)`];
const MAX_AGENT_TURNS = 40;

export async function askClaude(prompt: string, logLabel: string, asker: Asker): Promise<string> {
  await prepareWorkspace();
  const { mcpServers, allowedTools: allowedMcpTools } = await loadMcpServers(asker);

  const session = query({
    prompt,
    options: {
      cwd: WORKSPACE_PATH,
      settingSources: ["project"],
      settings: { autoMemoryEnabled: false, claudeMdExcludes: INSTRUCTIONS_ABOVE_WORKSPACE },
      tools: BUILTIN_TOOLS,
      mcpServers,
      allowedTools: [...WORKSPACE_ACCESS, ...allowedMcpTools],
      disallowedTools: PROTECTED_INSTRUCTIONS,
      permissionMode: "dontAsk",
      maxTurns: MAX_AGENT_TURNS,
      model: process.env.CLAUDE_MODEL || undefined,
    },
  });

  let answer: string | undefined;
  for await (const message of session) {
    if (message.type === "system" && message.subtype === "init") {
      await warnAboutUnconnectedServers(session, mcpServers, message.mcp_servers, logLabel);
    }
    if (message.type === "assistant") {
      logMcpToolCalls(message, logLabel);
    }
    if (message.type === "result") {
      answer = message.subtype === "success" ? message.result : `Sorry, I couldn't finish answering that (${message.subtype}).`;
      console.log(`[${logLabel}] ${message.subtype} in ${message.duration_ms}ms, $${message.total_cost_usd.toFixed(4)}`);
    }
  }
  return answer || "Sorry, I didn't come up with an answer.";
}

function logMcpToolCalls(message: Extract<SDKMessage, { type: "assistant" }>, logLabel: string) {
  for (const block of message.message.content) {
    if (block.type === "tool_use" && block.name.startsWith("mcp__")) {
      console.log(`[${logLabel}] tool: ${block.name}`);
    }
  }
}

async function warnAboutUnconnectedServers(
  session: AgentSession,
  configs: Record<string, McpServerConfig>,
  statusesAtInit: { name: string; status: string }[],
  logLabel: string,
) {
  const unconnected = Object.keys(configs).filter(
    (name) => statusesAtInit.find((server) => server.name === name)?.status !== "connected",
  );
  if (unconnected.length === 0) return;

  // The init message has no error details, so fetch them separately.
  let detailedStatuses: Awaited<ReturnType<AgentSession["mcpServerStatus"]>> = [];
  try {
    detailedStatuses = await session.mcpServerStatus();
  } catch (err) {
    console.warn(`[${logLabel}] couldn't fetch MCP server details: ${(err as Error).message}`);
  }

  for (const name of unconnected) {
    const status = detailedStatuses.find((server) => server.name === name);
    const config = configs[name];
    const url = "url" in config ? config.url : undefined;
    // Never log the headers: they hold tokens.
    console.warn(
      `[${logLabel}] ${name} MCP server is ${status?.status ?? "missing"}` +
        (url ? ` (url: ${url})` : "") +
        (status?.error ? `\n    error: ${status.error}` : ""),
    );
  }
}

if (import.meta.main) {
  const question = process.argv.slice(2).join(" ");
  if (!question) {
    console.error('Usage: npm run ask -- "your question"');
    process.exit(1);
  }
  console.log(await askClaude(question, "cli", { slackUserId: process.env.SLACK_USER_ID || undefined }));
}
