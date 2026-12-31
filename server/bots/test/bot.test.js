<<<<<<< HEAD
import test from "node:test";
import assert from "node:assert/strict";
import { composePost, hashPost, isNearDuplicate, validatePostLength } from "../content.js";
import {
  accountIndexForSlot,
  dueSlots,
  localDateKey,
  localTime,
  nextUnpostedSlot,
  randomDailySlots,
  resetStateForDate,
} from "../scheduler.js";
import { loadConfig, validateLiveConfig } from "../config.js";
import { BotApiClient } from "../apiClient.js";
import { createMongoBotStateStore } from "../state.js";
import { runCycle, statusSummary } from "../cli.js";

const slots = ["09:00", "13:00"];
const testTopics = ["AI workflows", "digital privacy", "creative practice"];
const privateEmail = "private@example.invalid";
const privatePassword = "local-test-password";

function makeConfig(overrides = {}) {
  return {
    timezone: "UTC",
    postsPerDay: 2,
    windowStart: "09:00",
    windowEnd: "21:00",
    minPostGapMinutes: 240,
    random: () => 0,
    topics: testTopics,
    accounts: [{ username: "testbot", email: privateEmail, password: privatePassword }],
    enabled: false,
    dryRun: true,
    apiBaseUrl: "http://127.0.0.1:1/api",
    ...overrides,
  };
}

function makeStore({ state = null, hashes = [], recentPosts = [], failSave = false } = {}) {
  const publishedHashes = new Set(hashes);
  const history = [...recentPosts];
  const store = {
    currentState: state,
    failSave,
    async load() {
      return this.currentState;
    },
    async hasPublishedHash(hash) {
      return publishedHashes.has(hash);
    },
    async getRecentPosts(limit) {
      return history.slice(-limit).reverse();
    },
    async recordPublishedPost(record) {
      publishedHashes.add(record.hash);
      history.push(record.text);
    },
    async saveState(nextState) {
      if (this.failSave) throw new Error("test state write failed");
      this.currentState = structuredClone(nextState);
    },
    hashes: publishedHashes,
    history,
  };
  return store;
}

function makeClient(createPost) {
  return {
    get() {
      return { createPost };
    },
  };
}

function makeLogger() {
  return {
    messages: [],
    warnings: [],
    errors: [],
    log(message) {
      this.messages.push(message);
    },
    warn(message) {
      this.warnings.push(message);
    },
    error(message) {
      this.errors.push(message);
    },
  };
}

function withBotEnv(values, action) {
  const names = [
    "BOT_ACCOUNTS_JSON",
    "BOT_RANDOM_WINDOW_START",
    "BOT_RANDOM_WINDOW_END",
    "BOT_MIN_POST_GAP_MINUTES",
    "BOT_TIMEZONE",
    "BOT_TOPICS",
  ];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of names) {
    if (Object.hasOwn(values, name)) process.env[name] = values[name];
    else delete process.env[name];
  }
  process.env.BOT_ACCOUNTS_JSON = JSON.stringify([
    { username: "testbot", email: privateEmail, password: privatePassword },
  ]);
  try {
    return action();
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
}

test("default schedule configures two random Kolkata slots in the daytime window", () => {
  withBotEnv({}, () => {
    const config = loadConfig();
    assert.equal(config.timezone, "Asia/Kolkata");
    assert.equal(config.postsPerDay, 2);
    assert.equal(config.windowStart, "09:00");
    assert.equal(config.windowEnd, "21:00");
    assert.equal(config.minPostGapMinutes, 240);
  });
});

test("due slots respect timezone and local-day boundaries", () => {
  const utcDate = new Date("2026-12-25T10:00:00Z");
  assert.equal(localTime("Asia/Kolkata", utcDate), "15:30");
  assert.equal(localDateKey("Asia/Kolkata", utcDate), "2026-12-25");
  assert.deepEqual(dueSlots(slots, "Asia/Kolkata", utcDate), ["09:00", "13:00"]);

  const afterUtcMidnight = new Date("2026-12-25T19:00:00Z");
  assert.equal(localDateKey("Asia/Kolkata", afterUtcMidnight), "2026-12-26");
  assert.equal(localTime("Asia/Kolkata", afterUtcMidnight), "00:30");
  assert.deepEqual(dueSlots(slots, "Asia/Kolkata", afterUtcMidnight), []);
});

test("random slots stay inside the configured window and maintain a four-hour gap", () => {
  for (let seed = 0; seed < 100; seed += 1) {
    let value = seed / 100;
    const slots = randomDailySlots("09:00", "21:00", 240, () => {
      value = (value * 73.123 + 0.173) % 1;
      return value;
    });
    assert.equal(slots.length, 2);
    assert.ok(slots[0] >= "09:00" && slots[0] <= "17:00");
    assert.ok(slots[1] <= "21:00");
    const minutes = (slot) => Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3));
    assert.ok(minutes(slots[1]) - minutes(slots[0]) >= 240);
  }
});

test("random slots reject windows that cannot fit the required separation", () => {
  assert.throws(() => randomDailySlots("09:00", "12:59", 240), /valid posting window/);
  assert.throws(() => randomDailySlots("invalid", "21:00", 240), /valid posting window/);
});

test("random schedule settings reject invalid boundaries and spacing", () => {
  for (const values of [
    { BOT_RANDOM_WINDOW_START: "9:00" },
    { BOT_RANDOM_WINDOW_END: "25:00" },
    { BOT_RANDOM_WINDOW_START: "20:00", BOT_RANDOM_WINDOW_END: "21:00" },
    { BOT_MIN_POST_GAP_MINUTES: "0" },
    { BOT_MIN_POST_GAP_MINUTES: "many" },
  ]) {
    withBotEnv(values, () => assert.throws(() => loadConfig(), /posting window|HH:MM/i));
  }
});

test("invalid timezone configuration is rejected", () => {
  withBotEnv({ BOT_TIMEZONE: "Mars/Phobos" }, () => {
    assert.throws(() => loadConfig(), /BOT_TIMEZONE/);
  });
});

test("topics can be configured and invalid topic lists are rejected", () => {
  withBotEnv({ BOT_TOPICS: "gardening, home cooking" }, () => {
    assert.deepEqual(loadConfig().topics, ["gardening", "home cooking"]);
  });
  for (const topics of ["", "privacy,", "AI, ai", "x".repeat(81)]) {
    withBotEnv({ BOT_TOPICS: topics }, () => {
      assert.throws(() => loadConfig(), /BOT_TOPICS/);
    });
  }
});

test("live configuration accepts local test credentials and rejects placeholders", () => {
  withBotEnv({}, () => {
    const config = loadConfig();
    assert.deepEqual(config.accounts.map((account) => account.username), ["testbot"]);
    assert.doesNotThrow(() => validateLiveConfig(config));
    config.accounts[0].password = "CHANGE_ME_PASSWORD";
    assert.throws(() => validateLiveConfig(config), /CHANGE_ME/);
  });
});

test("composer creates meaningfully varied posts across consecutive cursors", () => {
  const posts = Array.from({ length: 240 }, (_, cursor) => composePost(cursor, testTopics));
  assert.equal(new Set(posts).size, posts.length);
  assert.notEqual(posts[0], posts[1]);
  assert.notEqual(posts[0], posts[8]);
  assert.match(posts[0], /AI workflows/);
  assert.match(posts[8], /digital privacy/);
});

test("composed text is allowed at 500 characters and rejected above the limit", () => {
  assert.equal(validatePostLength("x".repeat(500)).length, 500);
  assert.throws(() => validatePostLength("x".repeat(501)), /limit is 500/);
  assert.throws(() => composePost(0, ["x".repeat(600)]), /limit is 500/);
});

test("published exact hashes and obvious near-duplicates are rejected", () => {
  const original = "A practical prompt about digital privacy: choose settings that protect your data before convenience wins.";
  assert.equal(hashPost(original), hashPost(original));
  assert.notEqual(hashPost(original), hashPost(`${original} `));
  assert.equal(
    isNearDuplicate(
      "A practical prompt about digital privacy; choose settings that protect your data before convenience wins!",
      [original]
    ),
    true
  );
});

test("distinct posts on the same subject are allowed by near-duplicate check", () => {
  const previous = "Digital privacy starts with knowing which apps can access your location. Review those permissions and remove any that no longer serve a purpose.";
  const distinct = "A useful privacy design makes its choices understandable before someone shares personal information.";
  assert.equal(isNearDuplicate(distinct, [previous]), false);
});

test("account assignment works with one or multiple configured accounts", () => {
  assert.deepEqual(slots.map((slot) => accountIndexForSlot(slot, slots)), [0, 1]);
  assert.deepEqual(slots.map((slot) => accountIndexForSlot(slot, slots, 1)), [0, 0]);
  assert.throws(() => accountIndexForSlot(slots[0], slots, 0), /At least one/);
});

test("date reset clears daily slots but preserves the persistent content cursor", () => {
  const previous = {
    key: "daily-posts",
    date: "2026-12-25",
    contentCursor: 19,
    postedSlots: ["09:00"],
    scheduledSlots: slots,
    postIds: ["old"],
  };
  assert.deepEqual(resetStateForDate(previous, "2026-12-26"), {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 19,
    postedSlots: [],
    scheduledSlots: [],
    postIds: [],
  });
  assert.equal(resetStateForDate(previous, "2026-12-25").contentCursor, 19);
  assert.equal(resetStateForDate({ date: "2026-12-25" }, "2026-12-26").contentCursor, 0);
});

test("Mongo state adapter persists the cursor and keeps per-post history queries keyed", async () => {
  const calls = {};
  const stateModel = {
    findOne(filter) {
      calls.loadedKey = filter.key;
      return { lean: async () => ({ key: filter.key, date: "2026-12-26", contentCursor: 8 }) };
    },
    async findOneAndUpdate(filter, update) {
      calls.saved = { filter, update };
    },
  };
  const historyModel = {
    async exists(filter) {
      calls.checkedHash = filter;
      return { _id: "history-entry" };
    },
    find(filter) {
      calls.recentKey = filter.key;
      const query = {
        sort() { return this; },
        limit(value) { calls.recentLimit = value; return this; },
        select() { return this; },
        lean: async () => [{ text: "previous post" }],
      };
      return query;
    },
    async create(record) {
      calls.recorded = record;
    },
  };
  const store = createMongoBotStateStore({ stateModel, historyModel });
  assert.equal((await store.load()).contentCursor, 8);
  assert.equal(await store.hasPublishedHash("sha256-hash"), true);
  assert.deepEqual(await store.getRecentPosts(100), ["previous post"]);
  await store.recordPublishedPost({ hash: "sha256-hash", text: "published", postId: "post-id" });
  await store.saveState({
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 9,
    scheduledSlots: slots,
    postedSlots: ["09:00"],
    postIds: ["post-id"],
  });
  assert.equal(calls.loadedKey, "daily-posts");
  assert.deepEqual(calls.checkedHash, { key: "daily-posts", hash: "sha256-hash" });
  assert.equal(calls.recentKey, "daily-posts");
  assert.equal(calls.recentLimit, 100);
  assert.deepEqual(calls.recorded, {
    key: "daily-posts",
    hash: "sha256-hash",
    text: "published",
    postId: "post-id",
  });
  assert.equal(calls.saved.update.$set.contentCursor, 9);
  assert.deepEqual(calls.saved.update.$set.scheduledSlots, slots);
});

test("immediate post chooses the next unposted daily slot", () => {
  assert.equal(nextUnpostedSlot(slots, []), "09:00");
  assert.equal(nextUnpostedSlot(slots, ["09:00"]), "13:00");
  assert.equal(nextUnpostedSlot(slots, slots), null);
});

test("successful post advances cursor, slot, and exact-text history", async () => {
  const store = makeStore();
  const published = [];
  const logger = makeLogger();
  await runCycle(
    makeConfig(),
    makeClient(async (text) => {
      published.push(text);
      return { post: { _id: "post-1" } };
    }),
    { now: () => new Date("2026-12-26T09:01:00Z"), stateStore: store, logger }
  );

  assert.deepEqual(published, [composePost(0, testTopics)]);
  assert.equal(store.currentState.contentCursor, 1);
  assert.deepEqual(store.currentState.postedSlots, ["09:00"]);
  assert.deepEqual(store.currentState.scheduledSlots, slots);
  assert.deepEqual(store.currentState.postIds, ["post-1"]);
  assert.equal(store.hashes.has(hashPost(published[0])), true);
  assert.equal(store.history.includes(published[0]), true);
});

test("cursor and unique content persist across simulated dates and worker restarts", async () => {
  let store = makeStore();
  const published = [];
  const apiClient = makeClient(async (text) => {
    published.push(text);
    return { post: { _id: `post-${published.length}` } };
  });

  await runCycle(makeConfig(), apiClient, {
    now: () => new Date("2026-12-25T09:01:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.equal(store.currentState.contentCursor, 1);

  store = makeStore({
    state: structuredClone(store.currentState),
    hashes: [...store.hashes],
    recentPosts: [...store.history],
  });
  await runCycle(makeConfig(), apiClient, {
    now: () => new Date("2026-12-26T19:00:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.equal(store.currentState.contentCursor, 3);
  assert.equal(store.currentState.date, "2026-12-26");
  assert.deepEqual(store.currentState.postedSlots, slots);
  assert.equal(new Set(published).size, 3);
});

test("saved exact hash is skipped and overdue slots receive distinct drafts", async () => {
  const firstDraft = composePost(0, testTopics);
  const state = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state, hashes: [hashPost(firstDraft)] });
  const published = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    published.push(text);
    return { post: { _id: `post-${published.length}` } };
  }), {
    now: () => new Date("2026-12-26T19:00:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });

  assert.equal(published.length, 2);
  assert.equal(new Set(published).size, 2);
  assert.equal(published.includes(firstDraft), false);
  assert.equal(store.currentState.contentCursor, 3);
  assert.deepEqual(store.currentState.postedSlots, slots);
});

test("exhausted candidate attempts skip the slot without publishing a duplicate", async () => {
  const state = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    postedSlots: [],
    postIds: [],
  };
  const hashes = Array.from({ length: 256 }, (_, cursor) => hashPost(composePost(cursor, testTopics)));
  const store = makeStore({ state, hashes });
  const logger = makeLogger();
  let apiCalls = 0;
  await runCycle(makeConfig(), makeClient(async () => {
    apiCalls += 1;
    return { post: { _id: "unexpected" } };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger,
  });
  assert.equal(apiCalls, 0);
  assert.equal(store.currentState.contentCursor, 0);
  assert.deepEqual(store.currentState.postedSlots, []);
  assert.match(logger.errors[0], /No acceptable post found in 256 candidates/);
});

test("post failure leaves slot, cursor, and successful history unchanged", async () => {
  const initialState = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 7,
    scheduledSlots: slots,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state: initialState });
  await assert.rejects(
    runCycle(makeConfig(), makeClient(async () => {
      throw new Error("post request failed");
    }), {
      now: () => new Date("2026-12-26T09:01:00Z"),
      stateStore: store,
      logger: makeLogger(),
    }),
    /post request failed/
  );
  assert.equal(store.currentState, initialState);
  assert.equal(store.history.length, 0);
  assert.equal(store.hashes.size, 0);
});

test("failed login does not mark a slot or add a post hash", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ message: "invalid" }), { status: 401 });
  const store = makeStore({
    state: {
      key: "daily-posts",
      date: "2026-12-26",
      contentCursor: 3,
      postedSlots: [],
      postIds: [],
    },
  });
  try {
    await assert.rejects(
      runCycle(
        makeConfig(),
        { get: (account) => new BotApiClient("https://socialx.test/api", account.email, account.password) },
        {
          now: () => new Date("2026-12-26T09:01:00Z"),
          stateStore: store,
          logger: makeLogger(),
        }
      ),
      /Bot login failed/
    );
    assert.deepEqual(store.currentState.postedSlots, []);
    assert.equal(store.currentState.contentCursor, 3);
    assert.equal(store.history.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("successful API response without a post ID is explicitly tracked by hash", async () => {
  const store = makeStore();
  const logger = makeLogger();
  const posted = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    posted.push(text);
    return { post: {} };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger,
  });
  assert.equal(store.currentState.postedSlots.includes("09:00"), true);
  assert.equal(store.currentState.contentCursor, 1);
  assert.equal(store.history[0], posted[0]);
  assert.deepEqual(store.currentState.postIds, []);
  assert.match(logger.warnings[0], /did not include a post ID/);
});

test("state persistence failure after API success is surfaced and exact text stays protected", async () => {
  const originalState = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    scheduledSlots: slots,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state: originalState, failSave: true });
  const firstAttempt = [];
  await assert.rejects(
    runCycle(makeConfig(), makeClient(async (text) => {
      firstAttempt.push(text);
      return { post: { _id: "post-after-write-failure" } };
    }), {
      now: () => new Date("2026-12-26T09:01:00Z"),
      stateStore: store,
      logger: makeLogger(),
    }),
    /accepted the post.*text hash was saved.*slot remains due/
  );
  assert.equal(store.currentState, originalState);
  assert.equal(store.hashes.has(hashPost(firstAttempt[0])), true);

  store.failSave = false;
  const retry = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    retry.push(text);
    return { post: { _id: "post-retry" } };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.notEqual(retry[0], firstAttempt[0]);
  assert.equal(store.currentState.postedSlots.includes("09:00"), true);
});

test("dry-run prints scheduled candidates without using API or state", async () => {
  const output = makeLogger();
  const store = {
    load() {
      throw new Error("dry-run must not read state");
    },
  };
  const client = {
    get() {
      throw new Error("dry-run must not use API");
    },
  };
  await runCycle(makeConfig(), client, {
    dryRun: true,
    stateStore: store,
    now: () => new Date("2026-12-26T00:00:00Z"),
    logger: output,
  });
  assert.equal(output.messages.length, 2);
  assert.ok(output.messages.every((message) => message.startsWith("[DRY-RUN")));
});

test("status summary never serializes configured credentials", () => {
  const config = makeConfig({
    apiBaseUrl: "https://url-user:url-password@socialx.test/api?token=url-token",
  });
  const status = JSON.stringify(statusSummary(config));
  assert.equal(status.includes(privateEmail), false);
  assert.equal(status.includes(privatePassword), false);
  assert.equal(status.includes("url-user"), false);
  assert.equal(status.includes("url-password"), false);
  assert.equal(status.includes("url-token"), false);
  assert.match(status, /socialx\.test\/api/);
  assert.match(status, /credentialsConfigured/);
});

test("API client reauthenticates once after an expired token", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let loginCount = 0;
  let postCount = 0;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, authorization: options.headers.Authorization });
    if (String(url).endsWith("/auth/login")) {
      loginCount += 1;
      return new Response(JSON.stringify({ token: `test-token-${loginCount}` }), { status: 200 });
    }
    postCount += 1;
    if (postCount === 1) return new Response(JSON.stringify({ message: "expired" }), { status: 401 });
    return new Response(JSON.stringify({ post: { _id: "test-post" } }), { status: 201 });
  };
  try {
    const client = new BotApiClient("https://socialx.test/api", privateEmail, privatePassword);
    const result = await client.createPost("Test post");
    assert.equal(result.post._id, "test-post");
    assert.equal(loginCount, 2);
    assert.deepEqual(
      requests.filter((request) => request.authorization).map((request) => request.authorization),
      ["Bearer test-token-1", "Bearer test-token-2"]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
=======
import test from "node:test";
import assert from "node:assert/strict";
import { composePost, hashPost, isNearDuplicate, validatePostLength } from "../content.js";
import {
  accountIndexForSlot,
  dueSlots,
  localDateKey,
  localTime,
  nextUnpostedSlot,
  randomDailySlots,
  resetStateForDate,
} from "../scheduler.js";
import { loadConfig, validateLiveConfig } from "../config.js";
import { BotApiClient } from "../apiClient.js";
import { createMongoBotStateStore } from "../state.js";
import { runCycle, statusSummary } from "../cli.js";

const slots = ["09:00", "13:00"];
const testTopics = ["AI workflows", "digital privacy", "creative practice"];
const privateEmail = "private@example.invalid";
const privatePassword = "local-test-password";

function makeConfig(overrides = {}) {
  return {
    timezone: "UTC",
    postsPerDay: 2,
    windowStart: "09:00",
    windowEnd: "21:00",
    minPostGapMinutes: 240,
    random: () => 0,
    topics: testTopics,
    accounts: [{ username: "testbot", email: privateEmail, password: privatePassword }],
    enabled: false,
    dryRun: true,
    apiBaseUrl: "http://127.0.0.1:1/api",
    ...overrides,
  };
}

function makeStore({ state = null, hashes = [], recentPosts = [], failSave = false } = {}) {
  const publishedHashes = new Set(hashes);
  const history = [...recentPosts];
  const store = {
    currentState: state,
    failSave,
    async load() {
      return this.currentState;
    },
    async hasPublishedHash(hash) {
      return publishedHashes.has(hash);
    },
    async getRecentPosts(limit) {
      return history.slice(-limit).reverse();
    },
    async recordPublishedPost(record) {
      publishedHashes.add(record.hash);
      history.push(record.text);
    },
    async saveState(nextState) {
      if (this.failSave) throw new Error("test state write failed");
      this.currentState = structuredClone(nextState);
    },
    hashes: publishedHashes,
    history,
  };
  return store;
}

function makeClient(createPost) {
  return {
    get() {
      return { createPost };
    },
  };
}

function makeLogger() {
  return {
    messages: [],
    warnings: [],
    errors: [],
    log(message) {
      this.messages.push(message);
    },
    warn(message) {
      this.warnings.push(message);
    },
    error(message) {
      this.errors.push(message);
    },
  };
}

function withBotEnv(values, action) {
  const names = [
    "BOT_ACCOUNTS_JSON",
    "BOT_RANDOM_WINDOW_START",
    "BOT_RANDOM_WINDOW_END",
    "BOT_MIN_POST_GAP_MINUTES",
    "BOT_TIMEZONE",
    "BOT_TOPICS",
  ];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of names) {
    if (Object.hasOwn(values, name)) process.env[name] = values[name];
    else delete process.env[name];
  }
  process.env.BOT_ACCOUNTS_JSON = JSON.stringify([
    { username: "testbot", email: privateEmail, password: privatePassword },
  ]);
  try {
    return action();
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
}

test("default schedule configures two random Kolkata slots in the daytime window", () => {
  withBotEnv({}, () => {
    const config = loadConfig();
    assert.equal(config.timezone, "Asia/Kolkata");
    assert.equal(config.postsPerDay, 2);
    assert.equal(config.windowStart, "09:00");
    assert.equal(config.windowEnd, "21:00");
    assert.equal(config.minPostGapMinutes, 240);
  });
});

test("due slots respect timezone and local-day boundaries", () => {
  const utcDate = new Date("2026-12-25T10:00:00Z");
  assert.equal(localTime("Asia/Kolkata", utcDate), "15:30");
  assert.equal(localDateKey("Asia/Kolkata", utcDate), "2026-12-25");
  assert.deepEqual(dueSlots(slots, "Asia/Kolkata", utcDate), ["09:00", "13:00"]);

  const afterUtcMidnight = new Date("2026-12-25T19:00:00Z");
  assert.equal(localDateKey("Asia/Kolkata", afterUtcMidnight), "2026-12-26");
  assert.equal(localTime("Asia/Kolkata", afterUtcMidnight), "00:30");
  assert.deepEqual(dueSlots(slots, "Asia/Kolkata", afterUtcMidnight), []);
});

test("random slots stay inside the configured window and maintain a four-hour gap", () => {
  for (let seed = 0; seed < 100; seed += 1) {
    let value = seed / 100;
    const slots = randomDailySlots("09:00", "21:00", 240, () => {
      value = (value * 73.123 + 0.173) % 1;
      return value;
    });
    assert.equal(slots.length, 2);
    assert.ok(slots[0] >= "09:00" && slots[0] <= "17:00");
    assert.ok(slots[1] <= "21:00");
    const minutes = (slot) => Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3));
    assert.ok(minutes(slots[1]) - minutes(slots[0]) >= 240);
  }
});

test("random slots reject windows that cannot fit the required separation", () => {
  assert.throws(() => randomDailySlots("09:00", "12:59", 240), /valid posting window/);
  assert.throws(() => randomDailySlots("invalid", "21:00", 240), /valid posting window/);
});

test("random schedule settings reject invalid boundaries and spacing", () => {
  for (const values of [
    { BOT_RANDOM_WINDOW_START: "9:00" },
    { BOT_RANDOM_WINDOW_END: "25:00" },
    { BOT_RANDOM_WINDOW_START: "20:00", BOT_RANDOM_WINDOW_END: "21:00" },
    { BOT_MIN_POST_GAP_MINUTES: "0" },
    { BOT_MIN_POST_GAP_MINUTES: "many" },
  ]) {
    withBotEnv(values, () => assert.throws(() => loadConfig(), /posting window|HH:MM/i));
  }
});

test("invalid timezone configuration is rejected", () => {
  withBotEnv({ BOT_TIMEZONE: "Mars/Phobos" }, () => {
    assert.throws(() => loadConfig(), /BOT_TIMEZONE/);
  });
});

test("topics can be configured and invalid topic lists are rejected", () => {
  withBotEnv({ BOT_TOPICS: "gardening, home cooking" }, () => {
    assert.deepEqual(loadConfig().topics, ["gardening", "home cooking"]);
  });
  for (const topics of ["", "privacy,", "AI, ai", "x".repeat(81)]) {
    withBotEnv({ BOT_TOPICS: topics }, () => {
      assert.throws(() => loadConfig(), /BOT_TOPICS/);
    });
  }
});

test("live configuration accepts local test credentials and rejects placeholders", () => {
  withBotEnv({}, () => {
    const config = loadConfig();
    assert.deepEqual(config.accounts.map((account) => account.username), ["testbot"]);
    assert.doesNotThrow(() => validateLiveConfig(config));
    config.accounts[0].password = "CHANGE_ME_PASSWORD";
    assert.throws(() => validateLiveConfig(config), /CHANGE_ME/);
  });
});

test("composer creates meaningfully varied posts across consecutive cursors", () => {
  const posts = Array.from({ length: 240 }, (_, cursor) => composePost(cursor, testTopics));
  assert.equal(new Set(posts).size, posts.length);
  assert.notEqual(posts[0], posts[1]);
  assert.notEqual(posts[0], posts[8]);
  assert.match(posts[0], /AI workflows/);
  assert.match(posts[8], /digital privacy/);
});

test("composed text is allowed at 500 characters and rejected above the limit", () => {
  assert.equal(validatePostLength("x".repeat(500)).length, 500);
  assert.throws(() => validatePostLength("x".repeat(501)), /limit is 500/);
  assert.throws(() => composePost(0, ["x".repeat(600)]), /limit is 500/);
});

test("published exact hashes and obvious near-duplicates are rejected", () => {
  const original = "A practical prompt about digital privacy: choose settings that protect your data before convenience wins.";
  assert.equal(hashPost(original), hashPost(original));
  assert.notEqual(hashPost(original), hashPost(`${original} `));
  assert.equal(
    isNearDuplicate(
      "A practical prompt about digital privacy; choose settings that protect your data before convenience wins!",
      [original]
    ),
    true
  );
});

test("distinct posts on the same subject are allowed by near-duplicate check", () => {
  const previous = "Digital privacy starts with knowing which apps can access your location. Review those permissions and remove any that no longer serve a purpose.";
  const distinct = "A useful privacy design makes its choices understandable before someone shares personal information.";
  assert.equal(isNearDuplicate(distinct, [previous]), false);
});

test("account assignment works with one or multiple configured accounts", () => {
  assert.deepEqual(slots.map((slot) => accountIndexForSlot(slot, slots)), [0, 1]);
  assert.deepEqual(slots.map((slot) => accountIndexForSlot(slot, slots, 1)), [0, 0]);
  assert.throws(() => accountIndexForSlot(slots[0], slots, 0), /At least one/);
});

test("date reset clears daily slots but preserves the persistent content cursor", () => {
  const previous = {
    key: "daily-posts",
    date: "2026-12-25",
    contentCursor: 19,
    postedSlots: ["09:00"],
    scheduledSlots: slots,
    postIds: ["old"],
  };
  assert.deepEqual(resetStateForDate(previous, "2026-12-26"), {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 19,
    postedSlots: [],
    scheduledSlots: [],
    postIds: [],
  });
  assert.equal(resetStateForDate(previous, "2026-12-25").contentCursor, 19);
  assert.equal(resetStateForDate({ date: "2026-12-25" }, "2026-12-26").contentCursor, 0);
});

test("Mongo state adapter persists the cursor and keeps per-post history queries keyed", async () => {
  const calls = {};
  const stateModel = {
    findOne(filter) {
      calls.loadedKey = filter.key;
      return { lean: async () => ({ key: filter.key, date: "2026-12-26", contentCursor: 8 }) };
    },
    async findOneAndUpdate(filter, update) {
      calls.saved = { filter, update };
    },
  };
  const historyModel = {
    async exists(filter) {
      calls.checkedHash = filter;
      return { _id: "history-entry" };
    },
    find(filter) {
      calls.recentKey = filter.key;
      const query = {
        sort() { return this; },
        limit(value) { calls.recentLimit = value; return this; },
        select() { return this; },
        lean: async () => [{ text: "previous post" }],
      };
      return query;
    },
    async create(record) {
      calls.recorded = record;
    },
  };
  const store = createMongoBotStateStore({ stateModel, historyModel });
  assert.equal((await store.load()).contentCursor, 8);
  assert.equal(await store.hasPublishedHash("sha256-hash"), true);
  assert.deepEqual(await store.getRecentPosts(100), ["previous post"]);
  await store.recordPublishedPost({ hash: "sha256-hash", text: "published", postId: "post-id" });
  await store.saveState({
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 9,
    scheduledSlots: slots,
    postedSlots: ["09:00"],
    postIds: ["post-id"],
  });
  assert.equal(calls.loadedKey, "daily-posts");
  assert.deepEqual(calls.checkedHash, { key: "daily-posts", hash: "sha256-hash" });
  assert.equal(calls.recentKey, "daily-posts");
  assert.equal(calls.recentLimit, 100);
  assert.deepEqual(calls.recorded, {
    key: "daily-posts",
    hash: "sha256-hash",
    text: "published",
    postId: "post-id",
  });
  assert.equal(calls.saved.update.$set.contentCursor, 9);
  assert.deepEqual(calls.saved.update.$set.scheduledSlots, slots);
});

test("immediate post chooses the next unposted daily slot", () => {
  assert.equal(nextUnpostedSlot(slots, []), "09:00");
  assert.equal(nextUnpostedSlot(slots, ["09:00"]), "13:00");
  assert.equal(nextUnpostedSlot(slots, slots), null);
});

test("successful post advances cursor, slot, and exact-text history", async () => {
  const store = makeStore();
  const published = [];
  const logger = makeLogger();
  await runCycle(
    makeConfig(),
    makeClient(async (text) => {
      published.push(text);
      return { post: { _id: "post-1" } };
    }),
    { now: () => new Date("2026-12-26T09:01:00Z"), stateStore: store, logger }
  );

  assert.deepEqual(published, [composePost(0, testTopics)]);
  assert.equal(store.currentState.contentCursor, 1);
  assert.deepEqual(store.currentState.postedSlots, ["09:00"]);
  assert.deepEqual(store.currentState.scheduledSlots, slots);
  assert.deepEqual(store.currentState.postIds, ["post-1"]);
  assert.equal(store.hashes.has(hashPost(published[0])), true);
  assert.equal(store.history.includes(published[0]), true);
});

test("cursor and unique content persist across simulated dates and worker restarts", async () => {
  let store = makeStore();
  const published = [];
  const apiClient = makeClient(async (text) => {
    published.push(text);
    return { post: { _id: `post-${published.length}` } };
  });

  await runCycle(makeConfig(), apiClient, {
    now: () => new Date("2026-12-25T09:01:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.equal(store.currentState.contentCursor, 1);

  store = makeStore({
    state: structuredClone(store.currentState),
    hashes: [...store.hashes],
    recentPosts: [...store.history],
  });
  await runCycle(makeConfig(), apiClient, {
    now: () => new Date("2026-12-26T19:00:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.equal(store.currentState.contentCursor, 3);
  assert.equal(store.currentState.date, "2026-12-26");
  assert.deepEqual(store.currentState.postedSlots, slots);
  assert.equal(new Set(published).size, 3);
});

test("saved exact hash is skipped and overdue slots receive distinct drafts", async () => {
  const firstDraft = composePost(0, testTopics);
  const state = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state, hashes: [hashPost(firstDraft)] });
  const published = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    published.push(text);
    return { post: { _id: `post-${published.length}` } };
  }), {
    now: () => new Date("2026-12-26T19:00:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });

  assert.equal(published.length, 2);
  assert.equal(new Set(published).size, 2);
  assert.equal(published.includes(firstDraft), false);
  assert.equal(store.currentState.contentCursor, 3);
  assert.deepEqual(store.currentState.postedSlots, slots);
});

test("exhausted candidate attempts skip the slot without publishing a duplicate", async () => {
  const state = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    postedSlots: [],
    postIds: [],
  };
  const hashes = Array.from({ length: 256 }, (_, cursor) => hashPost(composePost(cursor, testTopics)));
  const store = makeStore({ state, hashes });
  const logger = makeLogger();
  let apiCalls = 0;
  await runCycle(makeConfig(), makeClient(async () => {
    apiCalls += 1;
    return { post: { _id: "unexpected" } };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger,
  });
  assert.equal(apiCalls, 0);
  assert.equal(store.currentState.contentCursor, 0);
  assert.deepEqual(store.currentState.postedSlots, []);
  assert.match(logger.errors[0], /No acceptable post found in 256 candidates/);
});

test("post failure leaves slot, cursor, and successful history unchanged", async () => {
  const initialState = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 7,
    scheduledSlots: slots,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state: initialState });
  await assert.rejects(
    runCycle(makeConfig(), makeClient(async () => {
      throw new Error("post request failed");
    }), {
      now: () => new Date("2026-12-26T09:01:00Z"),
      stateStore: store,
      logger: makeLogger(),
    }),
    /post request failed/
  );
  assert.equal(store.currentState, initialState);
  assert.equal(store.history.length, 0);
  assert.equal(store.hashes.size, 0);
});

test("failed login does not mark a slot or add a post hash", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ message: "invalid" }), { status: 401 });
  const store = makeStore({
    state: {
      key: "daily-posts",
      date: "2026-12-26",
      contentCursor: 3,
      postedSlots: [],
      postIds: [],
    },
  });
  try {
    await assert.rejects(
      runCycle(
        makeConfig(),
        { get: (account) => new BotApiClient("https://socialx.test/api", account.email, account.password) },
        {
          now: () => new Date("2026-12-26T09:01:00Z"),
          stateStore: store,
          logger: makeLogger(),
        }
      ),
      /Bot login failed/
    );
    assert.deepEqual(store.currentState.postedSlots, []);
    assert.equal(store.currentState.contentCursor, 3);
    assert.equal(store.history.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("successful API response without a post ID is explicitly tracked by hash", async () => {
  const store = makeStore();
  const logger = makeLogger();
  const posted = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    posted.push(text);
    return { post: {} };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger,
  });
  assert.equal(store.currentState.postedSlots.includes("09:00"), true);
  assert.equal(store.currentState.contentCursor, 1);
  assert.equal(store.history[0], posted[0]);
  assert.deepEqual(store.currentState.postIds, []);
  assert.match(logger.warnings[0], /did not include a post ID/);
});

test("state persistence failure after API success is surfaced and exact text stays protected", async () => {
  const originalState = {
    key: "daily-posts",
    date: "2026-12-26",
    contentCursor: 0,
    scheduledSlots: slots,
    postedSlots: [],
    postIds: [],
  };
  const store = makeStore({ state: originalState, failSave: true });
  const firstAttempt = [];
  await assert.rejects(
    runCycle(makeConfig(), makeClient(async (text) => {
      firstAttempt.push(text);
      return { post: { _id: "post-after-write-failure" } };
    }), {
      now: () => new Date("2026-12-26T09:01:00Z"),
      stateStore: store,
      logger: makeLogger(),
    }),
    /accepted the post.*text hash was saved.*slot remains due/
  );
  assert.equal(store.currentState, originalState);
  assert.equal(store.hashes.has(hashPost(firstAttempt[0])), true);

  store.failSave = false;
  const retry = [];
  await runCycle(makeConfig(), makeClient(async (text) => {
    retry.push(text);
    return { post: { _id: "post-retry" } };
  }), {
    now: () => new Date("2026-12-26T09:01:00Z"),
    stateStore: store,
    logger: makeLogger(),
  });
  assert.notEqual(retry[0], firstAttempt[0]);
  assert.equal(store.currentState.postedSlots.includes("09:00"), true);
});

test("dry-run prints scheduled candidates without using API or state", async () => {
  const output = makeLogger();
  const store = {
    load() {
      throw new Error("dry-run must not read state");
    },
  };
  const client = {
    get() {
      throw new Error("dry-run must not use API");
    },
  };
  await runCycle(makeConfig(), client, {
    dryRun: true,
    stateStore: store,
    now: () => new Date("2026-12-26T00:00:00Z"),
    logger: output,
  });
  assert.equal(output.messages.length, 2);
  assert.ok(output.messages.every((message) => message.startsWith("[DRY-RUN")));
});

test("status summary never serializes configured credentials", () => {
  const config = makeConfig({
    apiBaseUrl: "https://url-user:url-password@socialx.test/api?token=url-token",
  });
  const status = JSON.stringify(statusSummary(config));
  assert.equal(status.includes(privateEmail), false);
  assert.equal(status.includes(privatePassword), false);
  assert.equal(status.includes("url-user"), false);
  assert.equal(status.includes("url-password"), false);
  assert.equal(status.includes("url-token"), false);
  assert.match(status, /socialx\.test\/api/);
  assert.match(status, /credentialsConfigured/);
});

test("API client reauthenticates once after an expired token", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let loginCount = 0;
  let postCount = 0;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, authorization: options.headers.Authorization });
    if (String(url).endsWith("/auth/login")) {
      loginCount += 1;
      return new Response(JSON.stringify({ token: `test-token-${loginCount}` }), { status: 200 });
    }
    postCount += 1;
    if (postCount === 1) return new Response(JSON.stringify({ message: "expired" }), { status: 401 });
    return new Response(JSON.stringify({ post: { _id: "test-post" } }), { status: 201 });
  };
  try {
    const client = new BotApiClient("https://socialx.test/api", privateEmail, privatePassword);
    const result = await client.createPost("Test post");
    assert.equal(result.post._id, "test-post");
    assert.equal(loginCount, 2);
    assert.deepEqual(
      requests.filter((request) => request.authorization).map((request) => request.authorization),
      ["Bearer test-token-1", "Bearer test-token-2"]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

>>>>>>> 94b47098294eb4dfb99ea99beb7cce459b02a5fe
