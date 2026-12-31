<<<<<<< HEAD
import mongoose from "mongoose";
import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
import { loadConfig, validateLiveConfig } from "./config.js";
import { BotApiClient } from "./apiClient.js";
import { createMongoBotStateStore } from "./state.js";
import { composePost, hashPost, isNearDuplicate } from "./content.js";
import {
  accountIndexForSlot,
  dueSlots,
  localDateKey,
  localTime,
  nextUnpostedSlot,
  randomDailySlots,
  resetStateForDate,
} from "./scheduler.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const MAX_DRAFT_ATTEMPTS = 256;
const RECENT_POST_LIMIT = 100;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class NoAcceptableDraftError extends Error {}

function safeApiBaseUrl(value) {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "configured (invalid URL)";
  }
}

export function statusSummary(config) {
  return {
    enabled: config.enabled,
    dryRun: config.dryRun,
    timezone: config.timezone,
    postsPerDay: config.postsPerDay,
    randomWindow: { start: config.windowStart, end: config.windowEnd },
    minPostGapMinutes: config.minPostGapMinutes,
    apiBaseUrl: safeApiBaseUrl(config.apiBaseUrl),
    accounts: config.accounts.map(({ username, email, password }) => ({
      username,
      credentialsConfigured: Boolean(email && password) &&
        !/CHANGE_ME_/i.test(email) &&
        !/CHANGE_ME_/i.test(password),
    })),
  };
}

async function findCandidate(config, stateStore, recentPosts, startCursor) {
  for (let attempt = 0; attempt < MAX_DRAFT_ATTEMPTS; attempt += 1) {
    const cursor = startCursor + attempt;
    const text = composePost(cursor, config.topics);
    const hash = hashPost(text);
    if (await stateStore.hasPublishedHash(hash)) continue;
    if (isNearDuplicate(text, recentPosts)) continue;
    return { text, hash, nextCursor: cursor + 1 };
  }
  throw new NoAcceptableDraftError(`No acceptable post found in ${MAX_DRAFT_ATTEMPTS} candidates.`);
}

export async function runCycle(config, client, {
  dryRun = false,
  postNow = false,
  now = () => new Date(),
  stateStore,
  logger = console,
} = {}) {
  const currentDate = now();
  const date = localDateKey(config.timezone, currentDate);

  if (dryRun) {
    const slots = randomDailySlots(config.windowStart, config.windowEnd, config.minPostGapMinutes, config.random || Math.random);
    slots.forEach((slot, index) => {
      const accountIndex = accountIndexForSlot(slot, slots, config.accounts.length);
      logger.log(`[DRY-RUN ${slot} @${config.accounts[accountIndex].username}] ${composePost(index, config.topics)}`);
    });
    return;
  }

  if (!stateStore) throw new Error("A bot state store is required for live posting.");
  const storedState = await stateStore.load(date);
  let state = resetStateForDate(storedState, date);
  if (state.scheduledSlots.length !== config.postsPerDay) {
    state = {
      ...state,
      scheduledSlots: randomDailySlots(config.windowStart, config.windowEnd, config.minPostGapMinutes, config.random || Math.random),
    };
    await stateStore.saveState(state);
  }
  const slots = state.scheduledSlots;
  const due = postNow
    ? [nextUnpostedSlot(slots, state.postedSlots)].filter(Boolean)
    : dueSlots(slots, config.timezone, currentDate)
      .filter((slot) => !state.postedSlots.includes(slot));

  for (const slot of due) {
    let candidate;
    try {
      const recentPosts = await stateStore.getRecentPosts(RECENT_POST_LIMIT);
      candidate = await findCandidate(config, stateStore, recentPosts, state.contentCursor);
    } catch (error) {
      if (error instanceof NoAcceptableDraftError) {
        logger.error(`Skipping ${slot}: ${error.message}`);
        continue;
      }
      throw error;
    }

    const accountIndex = accountIndexForSlot(slot, slots, config.accounts.length);
    const account = config.accounts[accountIndex];
    const result = await client.get(account).createPost(candidate.text);
    const postId = typeof result?.post?._id === "string" && result.post._id
      ? result.post._id
      : null;

    try {
      await stateStore.recordPublishedPost({
        hash: candidate.hash,
        text: candidate.text,
        postId,
      });
    } catch (error) {
      throw new Error(
        `SocialX accepted the post for ${slot}, but its duplicate-prevention history could not be saved. The slot remains due and a repeat may be possible.`,
        { cause: error }
      );
    }

    const nextState = {
      ...state,
      date,
      postedSlots: [...new Set([...state.postedSlots, slot])],
      postIds: postId ? [...state.postIds, postId] : state.postIds,
      contentCursor: candidate.nextCursor,
    };
    try {
      await stateStore.saveState(nextState);
    } catch (error) {
      throw new Error(
        `SocialX accepted the post for ${slot} and its text hash was saved, but the schedule state could not be saved. The slot remains due; the next run will avoid this exact text but may publish a different draft for that slot.`,
        { cause: error }
      );
    }
    state = nextState;

    if (!postId) {
      logger.warn(`Posted ${slot} @${account.username}, tracked by text hash; API response did not include a post ID.`);
    } else {
      logger.log(`Posted ${slot} @${account.username}: ${postId}`);
    }
  }

  if (due.length === 0) {
    logger.log(`No due posts for ${date}.`);
  }
}

export async function main(args = new Set(process.argv.slice(2))) {
  const dryRunArg = args.has("--dry-run");
  const onceArg = args.has("--once");
  const postNowArg = args.has("--post-now");
  const statusArg = args.has("--status");
  const startArg = args.has("--start");
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (statusArg) console.log(JSON.stringify(statusSummary(config), null, 2));
  if (dryRunArg) {
    await runCycle(config, null, { dryRun: true });
    return;
  }

  if (onceArg || postNowArg || startArg) {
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
    const stateStore = createMongoBotStateStore();
    try {
      await runCycle(config, client, { postNow: postNowArg, stateStore });
      if (onceArg || postNowArg) return;

      console.log(`Bot worker started at ${localTime(config.timezone)} ${config.timezone}.`);
      for (;;) {
        await sleep(60_000);
        await runCycle(config, client, { stateStore });
      }
    } finally {
      if (onceArg || postNowArg) await mongoose.disconnect();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
=======
import mongoose from "mongoose";
import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
import { loadConfig, validateLiveConfig } from "./config.js";
import { BotApiClient } from "./apiClient.js";
import { createMongoBotStateStore } from "./state.js";
import { composePost, hashPost, isNearDuplicate } from "./content.js";
import {
  accountIndexForSlot,
  dueSlots,
  localDateKey,
  localTime,
  nextUnpostedSlot,
  randomDailySlots,
  resetStateForDate,
} from "./scheduler.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const MAX_DRAFT_ATTEMPTS = 256;
const RECENT_POST_LIMIT = 100;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class NoAcceptableDraftError extends Error {}

function safeApiBaseUrl(value) {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "configured (invalid URL)";
  }
}

export function statusSummary(config) {
  return {
    enabled: config.enabled,
    dryRun: config.dryRun,
    timezone: config.timezone,
    postsPerDay: config.postsPerDay,
    randomWindow: { start: config.windowStart, end: config.windowEnd },
    minPostGapMinutes: config.minPostGapMinutes,
    apiBaseUrl: safeApiBaseUrl(config.apiBaseUrl),
    accounts: config.accounts.map(({ username, email, password }) => ({
      username,
      credentialsConfigured: Boolean(email && password) &&
        !/CHANGE_ME_/i.test(email) &&
        !/CHANGE_ME_/i.test(password),
    })),
  };
}

async function findCandidate(config, stateStore, recentPosts, startCursor) {
  for (let attempt = 0; attempt < MAX_DRAFT_ATTEMPTS; attempt += 1) {
    const cursor = startCursor + attempt;
    const text = composePost(cursor, config.topics);
    const hash = hashPost(text);
    if (await stateStore.hasPublishedHash(hash)) continue;
    if (isNearDuplicate(text, recentPosts)) continue;
    return { text, hash, nextCursor: cursor + 1 };
  }
  throw new NoAcceptableDraftError(`No acceptable post found in ${MAX_DRAFT_ATTEMPTS} candidates.`);
}

export async function runCycle(config, client, {
  dryRun = false,
  postNow = false,
  now = () => new Date(),
  stateStore,
  logger = console,
} = {}) {
  const currentDate = now();
  const date = localDateKey(config.timezone, currentDate);

  if (dryRun) {
    const slots = randomDailySlots(config.windowStart, config.windowEnd, config.minPostGapMinutes, config.random || Math.random);
    slots.forEach((slot, index) => {
      const accountIndex = accountIndexForSlot(slot, slots, config.accounts.length);
      logger.log(`[DRY-RUN ${slot} @${config.accounts[accountIndex].username}] ${composePost(index, config.topics)}`);
    });
    return;
  }

  if (!stateStore) throw new Error("A bot state store is required for live posting.");
  const storedState = await stateStore.load(date);
  let state = resetStateForDate(storedState, date);
  if (state.scheduledSlots.length !== config.postsPerDay) {
    state = {
      ...state,
      scheduledSlots: randomDailySlots(config.windowStart, config.windowEnd, config.minPostGapMinutes, config.random || Math.random),
    };
    await stateStore.saveState(state);
  }
  const slots = state.scheduledSlots;
  const due = postNow
    ? [nextUnpostedSlot(slots, state.postedSlots)].filter(Boolean)
    : dueSlots(slots, config.timezone, currentDate)
      .filter((slot) => !state.postedSlots.includes(slot));

  for (const slot of due) {
    let candidate;
    try {
      const recentPosts = await stateStore.getRecentPosts(RECENT_POST_LIMIT);
      candidate = await findCandidate(config, stateStore, recentPosts, state.contentCursor);
    } catch (error) {
      if (error instanceof NoAcceptableDraftError) {
        logger.error(`Skipping ${slot}: ${error.message}`);
        continue;
      }
      throw error;
    }

    const accountIndex = accountIndexForSlot(slot, slots, config.accounts.length);
    const account = config.accounts[accountIndex];
    const result = await client.get(account).createPost(candidate.text);
    const postId = typeof result?.post?._id === "string" && result.post._id
      ? result.post._id
      : null;

    try {
      await stateStore.recordPublishedPost({
        hash: candidate.hash,
        text: candidate.text,
        postId,
      });
    } catch (error) {
      throw new Error(
        `SocialX accepted the post for ${slot}, but its duplicate-prevention history could not be saved. The slot remains due and a repeat may be possible.`,
        { cause: error }
      );
    }

    const nextState = {
      ...state,
      date,
      postedSlots: [...new Set([...state.postedSlots, slot])],
      postIds: postId ? [...state.postIds, postId] : state.postIds,
      contentCursor: candidate.nextCursor,
    };
    try {
      await stateStore.saveState(nextState);
    } catch (error) {
      throw new Error(
        `SocialX accepted the post for ${slot} and its text hash was saved, but the schedule state could not be saved. The slot remains due; the next run will avoid this exact text but may publish a different draft for that slot.`,
        { cause: error }
      );
    }
    state = nextState;

    if (!postId) {
      logger.warn(`Posted ${slot} @${account.username}, tracked by text hash; API response did not include a post ID.`);
    } else {
      logger.log(`Posted ${slot} @${account.username}: ${postId}`);
    }
  }

  if (due.length === 0) {
    logger.log(`No due posts for ${date}.`);
  }
}

export async function main(args = new Set(process.argv.slice(2))) {
  const dryRunArg = args.has("--dry-run");
  const onceArg = args.has("--once");
  const postNowArg = args.has("--post-now");
  const statusArg = args.has("--status");
  const startArg = args.has("--start");
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (statusArg) console.log(JSON.stringify(statusSummary(config), null, 2));
  if (dryRunArg) {
    await runCycle(config, null, { dryRun: true });
    return;
  }

  if (onceArg || postNowArg || startArg) {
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
    const stateStore = createMongoBotStateStore();
    try {
      await runCycle(config, client, { postNow: postNowArg, stateStore });
      if (onceArg || postNowArg) return;

      console.log(`Bot worker started at ${localTime(config.timezone)} ${config.timezone}.`);
      for (;;) {
        await sleep(60_000);
        await runCycle(config, client, { stateStore });
      }
    } finally {
      if (onceArg || postNowArg) await mongoose.disconnect();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

>>>>>>> 94b47098294eb4dfb99ea99beb7cce459b02a5fe
