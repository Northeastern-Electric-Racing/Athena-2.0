import type { McpServer } from "./types.ts";

export const confluence: McpServer = {
  name: "confluence",

  // executeWrite and executeDestructive are deliberately left out.
  allowedTools: ["searchConfluence", "getConfluenceContent", "getAccessibleAtlassianResources", "discover", "executeRead"],

  connect() {
    const token = process.env.ATLASSIAN_API_TOKEN;
    const email = process.env.ATLASSIAN_EMAIL;
    if (!token) return undefined;

    const isPersonalToken = Boolean(email);
    const authorization = isPersonalToken
      ? `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`
      : `Bearer ${token}`;

    return {
      type: "http",
      url: "https://mcp.atlassian.com/v2/mcp",
      headers: { Authorization: authorization },
    };
  },
};
