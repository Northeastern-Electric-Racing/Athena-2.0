import { checkMcpConnections, type McpConnectionStatus } from "../mcp/status.ts";
import type { SlashCommand } from "./types.ts";

const STATUS_ICONS: Record<McpConnectionStatus["status"], string> = {
  connected: ":white_check_mark:",
  failed: ":x:",
  skipped: ":x:",
  "timed out": ":hourglass:",
  "needs-auth": ":warning:",
  disabled: ":white_circle:",
  "not configured": ":white_circle:",
};

const MAX_ERROR_LENGTH = 300;

function truncate(text: string, maxLength: number) {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

function formatStatusLine({ name, status, toolCount, error }: McpConnectionStatus) {
  let line = `${STATUS_ICONS[status]} *${name}*: ${status}`;
  if (toolCount !== undefined) line += ` (${toolCount} tools)`;
  if (error) line += `\n      \`${truncate(error, MAX_ERROR_LENGTH).replaceAll("`", "'")}\``;
  return line;
}

export const connections: SlashCommand = {
  name: "/connections",
  description: "Check which of the bot's tools (MCP connections) are working",
  ackText: ":hourglass_flowing_sand: Checking MCP connections…",

  async run({ userId }) {
    // Checked as the person asking, because FinishLine can work for one person and not another.
    const statuses = await checkMcpConnections({ slackUserId: userId });
    if (statuses.length === 0) return "No MCP servers are set up (see mcp/index.ts).";

    return `*MCP connections* (checked as you)\n${statuses.map(formatStatusLine).join("\n")}`;
  },
};
