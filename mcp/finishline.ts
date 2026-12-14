import type { McpServer } from "./types.ts";

export const finishline: McpServer = {
  name: "finishline",

  // FinishLine's tools are all read-only today. Switch to an explicit list if it ever adds write tools.
  allowedTools: "all",

  connect({ slackUserId }) {
    const url = process.env.FINISHLINE_MCP_URL;
    const token = process.env.FINISHLINE_API_TOKEN;
    const organizationId = process.env.FINISHLINE_ORGANIZATION_ID;
    const carId = process.env.FINISHLINE_CAR_ID;
    if (!url || !token) return undefined;
    // FinishLine rejects the organization token without a Slack user, and the SDK then reports a
    // misleading OAuth error instead of the real one.
    if (!slackUserId) throw new Error("needs the asker's Slack user id (set SLACK_USER_ID when running from the command line)");

    const headers: Record<string, string> = { "x-api-key": token, "x-slackbot-user-id": slackUserId };
    if (organizationId) headers.organizationid = organizationId;
    if (carId) headers.carid = carId;

    return { type: "http", url, headers };
  },
};
