import type { McpServer } from "./types.ts";

const DEFAULT_TOOLSETS = "context,repos,issues,pull_requests,actions";

export const github: McpServer = {
  name: "github",

  // The /readonly URL means the server only offers read tools.
  allowedTools: "all",

  connect() {
    const token = process.env.GITHUB_MCP_TOKEN;
    if (!token) return undefined;

    return {
      type: "http",
      url: "https://api.githubcopilot.com/mcp/readonly",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-MCP-Readonly": "true",
        "X-MCP-Toolsets": process.env.GITHUB_MCP_TOOLSETS || DEFAULT_TOOLSETS,
      },
    };
  },
};
