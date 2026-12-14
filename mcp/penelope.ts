import type { McpServer } from "./types.ts";

export const penelope: McpServer = {
  name: "penelope",

  // export_series and export_query are left out: they return a file URL for a code sandbox, which this agent doesn't have.
  allowedTools: [
    "car_info",
    "search_topics",
    "browse_topics",
    "describe_topic",
    "list_runs",
    "describe_table",
    "get_series",
    "run_query",
  ],

  connect() {
    const url = process.env.PENELOPE_MCP_URL;
    const token = process.env.PENELOPE_API_TOKEN;
    if (!url || !token) return undefined;

    return { type: "http", url, headers: { Authorization: `Bearer ${token}` } };
  },
};
