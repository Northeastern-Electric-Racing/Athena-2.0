import type { McpServerConfig } from "@anthropic-ai/claude-agent-sdk";
import type { Asker, McpServer } from "./types.ts";
import { finishline } from "./finishline.ts";
import { confluence } from "./confluence.ts";
import { penelope } from "./penelope.ts";
import { github } from "./github.ts";

const SERVERS: McpServer[] = [finishline, confluence, penelope, github];

export const SERVER_NAMES = SERVERS.map((server) => server.name);

export const NOT_CONFIGURED = "not configured";

export type SkippedServer = { name: string; reason: string };

export type LoadedMcpServers = {
  mcpServers: Record<string, McpServerConfig>;
  allowedTools: string[];
  skipped: SkippedServer[];
};

export async function loadMcpServers(asker: Asker): Promise<LoadedMcpServers> {
  const loaded: LoadedMcpServers = { mcpServers: {}, allowedTools: [], skipped: [] };

  for (const server of SERVERS) {
    let config: McpServerConfig | undefined;
    try {
      config = await server.connect(asker);
    } catch (err) {
      const reason = (err as Error).message;
      console.error(`${server.name} MCP server: ${reason}, skipping it`);
      loaded.skipped.push({ name: server.name, reason });
      continue;
    }

    if (!config) {
      loaded.skipped.push({ name: server.name, reason: NOT_CONFIGURED });
      continue;
    }

    const urlProblem = findUrlProblem(config);
    if (urlProblem) {
      console.error(`${server.name} MCP server: ${urlProblem}, skipping it`);
      loaded.skipped.push({ name: server.name, reason: urlProblem });
      continue;
    }

    loaded.mcpServers[server.name] = config;
    loaded.allowedTools.push(...allowedToolNames(server));
  }

  return loaded;
}

function allowedToolNames(server: McpServer): string[] {
  const prefix = `mcp__${server.name}`;
  if (server.allowedTools === "all") return [prefix];
  return server.allowedTools.map((tool) => `${prefix}__${tool}`);
}

// The SDK reports a bad URL only as "failed", with no reason.
function findUrlProblem(config: McpServerConfig): string | undefined {
  if (!("url" in config) || typeof config.url !== "string") return undefined;

  let parsed: URL;
  try {
    parsed = new URL(config.url);
  } catch {
    return `invalid url "${config.url}"`;
  }

  const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
  return isHttp ? undefined : `url "${config.url}" must start with http:// or https://`;
}
