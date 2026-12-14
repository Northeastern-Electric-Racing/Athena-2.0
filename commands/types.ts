import type { App, types } from "@slack/bolt";

export type SlashCommandContext = {
  text: string;
  userId: string;
  channelId: string;
  client: App["client"];
};

export type SlashCommandReply = string | { text: string; blocks?: types.KnownBlock[] };

export type SlashCommand = {
  name: string;
  description: string;
  visibility?: "ephemeral" | "in_channel";
  /** Shown immediately while run() works. Set it for anything slower than Slack's 3-second limit. */
  ackText?: string;
  run(context: SlashCommandContext): Promise<SlashCommandReply> | SlashCommandReply;
};
