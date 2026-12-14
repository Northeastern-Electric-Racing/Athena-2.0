import type { McpServerConfig } from "@anthropic-ai/claude-agent-sdk";

export type Asker = {
  slackUserId?: string;
};

export type McpServer = {
  name: string;

  /** "all" also allows any tool the server adds later, so use it only for servers that are entirely read-only. */
  allowedTools: string[] | "all";

  /** Returns undefined when the server's env vars aren't set, and the bot runs without it. */
  connect(asker: Asker): Promise<McpServerConfig | undefined> | McpServerConfig | undefined;
};
