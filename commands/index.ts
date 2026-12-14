import type { App } from "@slack/bolt";
import type { SlashCommand } from "./types.ts";
import { connections } from "./connections.ts";

const COMMANDS: SlashCommand[] = [connections];

export function registerCommands(app: App) {
  for (const command of COMMANDS) {
    app.command(command.name, async ({ command: payload, ack, respond, client }) => {
      await ack(command.ackText ? { response_type: "ephemeral", text: command.ackText } : undefined);
      console.log(`[${payload.channel_id} ${payload.user_id}] ${command.name} ${payload.text}`.trimEnd());

      try {
        const reply = await command.run({
          text: payload.text.trim(),
          userId: payload.user_id,
          channelId: payload.channel_id,
          client,
        });
        const message = typeof reply === "string" ? { text: reply } : reply;
        await respond({ response_type: command.visibility ?? "ephemeral", ...message });
      } catch (err) {
        console.error(`${command.name} failed:`, err);
        await respond({ response_type: "ephemeral", text: `:warning: ${command.name} failed: ${(err as Error).message}` });
      }
    });
  }
}
