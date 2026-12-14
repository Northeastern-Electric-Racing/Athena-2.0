import { App } from "@slack/bolt";
import { askClaude } from "./ask.ts";
import { buildThreadPrompt, type BotIdentity } from "./thread.ts";
import { registerCommands } from "./commands/index.ts";
import { WORKSPACE_PATH } from "./workspace.ts";

type SlackClient = App["client"];

type IncomingMessage = {
  channel: string;
  ts: string;
  threadTs: string;
  text: string;
  author: string | undefined;
};

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

const ANSWER_FAILED_REPLY = ":warning: Sorry, something went wrong and I couldn't answer that. Try again in a bit.";

const threadsFollowedWithoutMention = new Set<string>();
const latestJobByThread = new Map<string, Promise<void>>();

function threadKeyOf(channel: string, threadTs: string) {
  return `${channel}:${threadTs}`;
}

function isBareMention(text: string) {
  return text.replace(/<@[A-Z0-9]+>/g, "").trim() === "";
}

function mentionsBot(text: string, botUserId: string | undefined) {
  return botUserId !== undefined && text.includes(`<@${botUserId}>`);
}

function runAfterPreviousJobInThread(threadKey: string, job: () => Promise<void>) {
  const previousJob = latestJobByThread.get(threadKey) ?? Promise.resolve();
  const thisJob = previousJob.then(job).catch(console.error);
  latestJobByThread.set(threadKey, thisJob);
  thisJob.finally(() => {
    if (latestJobByThread.get(threadKey) === thisJob) latestJobByThread.delete(threadKey);
  });
}

async function setEyesReaction(client: SlackClient, action: "add" | "remove", channel: string, ts: string) {
  try {
    await client.reactions[action]({ channel, timestamp: ts, name: "eyes" });
  } catch (err) {
    console.warn(`reactions.${action} failed:`, (err as Error).message);
  }
}

function answer(client: SlackClient, bot: BotIdentity, message: IncomingMessage) {
  const { channel, ts, threadTs, text, author } = message;
  const threadKey = threadKeyOf(channel, threadTs);

  // Log ids only, never the message text: questions can be private.
  if (isBareMention(text)) {
    console.log(`[${threadKey} ${author}] received ${ts}: bare @mention, ignoring`);
    return;
  }
  // MCP servers act with the author's permissions, so with no author we don't answer at all.
  if (!author) {
    console.log(`[${threadKey}] received ${ts}: no author, ignoring`);
    return;
  }
  console.log(`[${threadKey} ${author}] received ${ts}`);

  void setEyesReaction(client, "add", channel, ts);

  const logLabel = `${threadKey} ${author}`;

  runAfterPreviousJobInThread(threadKey, async () => {
    try {
      // Until the thread is confirmed to exist, failures are only logged: Slack posts a reply to a
      // missing thread as a new message in the channel.
      const prompt = await buildThreadPrompt({ client, channel, threadTs, upToTs: ts, bot });
      if (prompt === undefined) {
        console.warn(`[${logLabel}] thread not found for ${ts}, not replying`);
        return;
      }

      let reply: string;
      try {
        reply = await askClaude(prompt, logLabel, { slackUserId: author });
      } catch (err) {
        console.error(`[${logLabel}] answering ${ts} failed:`, err);
        reply = ANSWER_FAILED_REPLY;
      }
      await client.chat.postMessage({ channel, thread_ts: threadTs, text: reply });
    } catch (err) {
      console.error(`[${logLabel}] couldn't reply to ${ts}:`, err);
    } finally {
      await setEyesReaction(client, "remove", channel, ts);
    }
  });
}

app.event("app_mention", async ({ event, client, context }) => {
  const isTopLevel = event.thread_ts === undefined;
  const threadTs = event.thread_ts ?? event.ts;
  if (isTopLevel) threadsFollowedWithoutMention.add(threadKeyOf(event.channel, threadTs));

  answer(client, context, {
    channel: event.channel,
    ts: event.ts,
    threadTs,
    text: event.text,
    author: event.user,
  });
});

app.message(async ({ message, client, context }) => {
  const isEditJoinOrBot = message.subtype !== undefined || message.bot_id !== undefined;
  if (isEditJoinOrBot || !message.text) return;

  const isDirectMessage = message.channel_type === "im";
  const isInFollowedThread =
    message.thread_ts !== undefined && threadsFollowedWithoutMention.has(threadKeyOf(message.channel, message.thread_ts));
  const isHandledByAppMention = mentionsBot(message.text, context.botUserId);

  if (!isDirectMessage && (!isInFollowedThread || isHandledByAppMention)) return;

  answer(client, context, {
    channel: message.channel,
    ts: message.ts,
    threadTs: message.thread_ts ?? message.ts,
    text: message.text,
    author: message.user,
  });
});

registerCommands(app);

await app.start();
console.log(`Athena running (Socket Mode). Workspace: ${WORKSPACE_PATH}`);
