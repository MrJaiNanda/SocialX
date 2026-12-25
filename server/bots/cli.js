import mongoose from "mongoose";
import dotenv from "dotenv";
import { loadConfig, validateLiveConfig } from "./config.js";
import { BotApiClient } from "./apiClient.js";
import { BotState } from "./state.js";
import { composePost } from "./content.js";
import { dueSlots, localDateKey, localTime } from "./scheduler.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const args = new Set(process.argv.slice(2));
const dryRunArg = args.has("--dry-run");
const onceArg = args.has("--once");
const statusArg = args.has("--status");
const startArg = args.has("--start");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runCycle(config, client, dryRun) {
  const date = localDateKey(config.timezone);

  if (dryRun) {
    config.postTimes.forEach((slot, index) => {
      console.log(`[DRY-RUN ${slot}] ${composePost(index)}`);
    });
    return;
  }

  let state = await BotState.findOne({ key: config.username }).lean();
  if (!state || state.date !== date) {
    state = { key: config.username, date, postedSlots: [], postIds: [] };
  }

  const due = dueSlots(config.postTimes, config.timezone).filter((slot) => !state.postedSlots.includes(slot));
  for (const slot of due) {
    const text = composePost((state.postIds?.length || 0) + state.postedSlots.length);
    if (!client.token) await client.login(config.email, config.password);
    const result = await client.createPost(text);
    const postId = result.post?._id;
    await BotState.findOneAndUpdate(
      { key: config.username },
      {
        $set: { date, updatedAt: new Date() },
        $addToSet: { postedSlots: slot },
        ...(postId ? { $push: { postIds: postId } } : {}),
      },
      { upsert: true, new: true }
    );
    console.log(`Posted ${slot}: ${postId ? "created" : "success"}`);
  }
  if (due.length === 0) {
    console.log(`No due posts for ${date}.`);
  }
}

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (statusArg) {
    console.log(JSON.stringify({
      bot: config.username,
      enabled: config.enabled,
      dryRun: config.dryRun,
      timezone: config.timezone,
      postTimes: config.postTimes,
      apiBaseUrl: config.apiBaseUrl,
      liveCredentialsConfigured: !/CHANGE_ME_/i.test(config.username) &&
        !/CHANGE_ME_/i.test(config.email) &&
        !/CHANGE_ME_/i.test(config.password),
    }, null, 2));
  }

  if (dryRunArg) {
    await runCycle(config, null, true);
    return;
  }

  if (onceArg || startArg) {
    try {
      validateLiveConfig(config);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    if (!config.enabled || config.dryRun) {
      console.error("Set BOT_ENABLED=true and BOT_DRY_RUN=false before live bot operations.");
      process.exitCode = 1;
      return;
    }

    await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/socialx");
    const client = new BotApiClient(config.apiBaseUrl);
    await client.login(config.email, config.password);
    await runCycle(config, client, false);

    if (onceArg) {
      await mongoose.disconnect();
      return;
    }

    console.log(`Bot worker started at ${localTime(config.timezone)} ${config.timezone}.`);
    for (;;) {
      await sleep(60_000);
      await runCycle(config, client, false);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
