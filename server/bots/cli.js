import mongoose from "mongoose";
import dotenv from "dotenv";
import { loadConfig, validateLiveConfig } from "./config.js";
import { BotApiClient } from "./apiClient.js";
import { BotState } from "./state.js";
import { composePost } from "./content.js";
import { accountIndexForSlot, dueSlots, localDateKey, localTime, resetStateForDate } from "./scheduler.js";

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
      console.log(`[DRY-RUN ${slot} @${config.accounts[index].username}] ${composePost(index)}`);
    });
    return;
  }

  const storedState = await BotState.findOne({ key: "daily-posts" }).lean();
  let state = resetStateForDate(storedState, date);
  if (storedState?.date !== date) {
    state = await BotState.findOneAndUpdate(
      { key: "daily-posts" },
      { $set: { date, postedSlots: [], postIds: [], updatedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  }

  const due = dueSlots(config.postTimes, config.timezone).filter((slot) => !state.postedSlots.includes(slot));
  for (const slot of due) {
    const index = accountIndexForSlot(slot, config.postTimes);
    const account = config.accounts[index];
    const accountClient = client.get(account);
    const text = composePost(index);
    const result = await accountClient.createPost(text);
    const postId = result.post?._id;
    await BotState.findOneAndUpdate(
      { key: "daily-posts" },
      {
        $set: { date, updatedAt: new Date() },
        $addToSet: { postedSlots: slot },
        ...(postId ? { $push: { postIds: postId } } : {}),
      },
      { upsert: true, new: true }
    );
    console.log(`Posted ${slot} @${account.username}: ${postId ? "created" : "success"}`);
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
      enabled: config.enabled,
      dryRun: config.dryRun,
      timezone: config.timezone,
      postTimes: config.postTimes,
      apiBaseUrl: config.apiBaseUrl,
      accounts: config.accounts.map(({ username, email, password }) => ({
        username,
        credentialsConfigured: Boolean(email && password) &&
          !/CHANGE_ME_/i.test(email) &&
          !/CHANGE_ME_/i.test(password),
      })),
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
    const client = {
      clients: new Map(),
      get(account) {
        const key = account.username.toLowerCase();
        if (!this.clients.has(key)) {
          this.clients.set(key, new BotApiClient(config.apiBaseUrl, account.email, account.password));
        }
        return this.clients.get(key);
      },
    };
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
