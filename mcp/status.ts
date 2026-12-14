import { query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { loadMcpServers, NOT_CONFIGURED, SERVER_NAMES, type SkippedServer } from "./index.ts";
import type { Asker } from "./types.ts";

type AgentSession = ReturnType<typeof query>;
type SdkServerStatus = Awaited<ReturnType<AgentSession["mcpServerStatus"]>>[number];

export type McpConnectionStatus = {
  name: string;
  status: Exclude<SdkServerStatus["status"], "pending"> | "not configured" | "skipped" | "timed out";
  error?: string;
  toolCount?: number;
};

const CONNECT_TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 250;
const DEFAULT_CLI_SLACK_USER_ID = "U06D5RURPMF";

export async function checkMcpConnections(asker: Asker): Promise<McpConnectionStatus[]> {
  const { mcpServers, skipped } = await loadMcpServers(asker);
  const serverNames = Object.keys(mcpServers);

  const results = new Map<string, McpConnectionStatus>();
  for (const server of skipped) results.set(server.name, statusOfSkipped(server));

  if (serverNames.length > 0) {
    // An empty settingSources keeps out MCP servers from your own Claude settings.
    const session = query({
      prompt: promptThatNeverSends(),
      options: { mcpServers, settingSources: [], tools: [], permissionMode: "dontAsk" },
    });
    try {
      for (const status of await waitForServersToSettle(session, serverNames)) results.set(status.name, status);
    } finally {
      session.close();
    }
  }

  return SERVER_NAMES.flatMap((name) => results.get(name) ?? []);
}

function statusOfSkipped({ name, reason }: SkippedServer): McpConnectionStatus {
  return reason === NOT_CONFIGURED ? { name, status: "not configured" } : { name, status: "skipped", error: reason };
}

// The session connects its MCP servers but never calls the model, so checking costs nothing.
function promptThatNeverSends(): AsyncIterable<SDKUserMessage> {
  return { [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }) };
}

async function waitForServersToSettle(session: AgentSession, serverNames: string[]): Promise<McpConnectionStatus[]> {
  const deadline = Date.now() + CONNECT_TIMEOUT_MS;

  while (true) {
    // The session also reports servers from the Claude login (e.g. claude.ai connectors); ignore them.
    const statuses = (await session.mcpServerStatus()).filter((server) => serverNames.includes(server.name));
    const statusOf = (name: string) => statuses.find((server) => server.name === name);
    const allSettled = serverNames.every((name) => {
      const status = statusOf(name);
      return status !== undefined && status.status !== "pending";
    });

    if (allSettled || Date.now() > deadline) {
      return serverNames.map((name) => {
        const status = statusOf(name);
        return {
          name,
          status: !status || status.status === "pending" ? "timed out" : status.status,
          error: status?.error,
          toolCount: status?.tools?.length,
        };
      });
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

if (import.meta.main) {
  const statuses = await checkMcpConnections({ slackUserId: process.env.SLACK_USER_ID || DEFAULT_CLI_SLACK_USER_ID });
  for (const { name, status, toolCount, error } of statuses) {
    const tools = toolCount !== undefined ? ` (${toolCount} tools)` : "";
    const detail = error ? ` - ${error}` : "";
    console.log(`${name}: ${status}${tools}${detail}`);
  }
}
