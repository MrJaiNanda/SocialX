import test from "node:test";
import assert from "node:assert/strict";
import { composePost } from "../content.js";
import { accountIndexForSlot, dueSlots, localDateKey, localTime, resetStateForDate } from "../scheduler.js";
import { loadConfig, validateLiveConfig } from "../config.js";
import { BotApiClient } from "../apiClient.js";

test("daily schedule contains four supported posts", () => {
  const posts = [0, 1, 2, 3].map(composePost);
  assert.equal(posts.length, 4);
  posts.forEach((post) => {
    assert.ok(post.length > 0);
    assert.ok(post.length <= 500);
  });
});

test("due slots respect timezone and do not repeat future slots", () => {
  const date = new Date("2026-12-25T10:00:00Z");
  assert.equal(localTime("Asia/Kolkata", date), "15:30");
  assert.equal(localDateKey("Asia/Kolkata", date), "2026-12-25");
  assert.deepEqual(
    dueSlots(["09:00", "12:00", "15:00", "18:00"], "Asia/Kolkata", date),
    ["09:00", "12:00", "15:00"]
  );
});

test("each of four schedule slots maps to one distinct bot account", () => {
  const slots = ["09:00", "12:00", "15:00", "18:00"];
  assert.deepEqual(slots.map((slot) => accountIndexForSlot(slot, slots)), [0, 1, 2, 3]);
});

test("daily state resets completed slots on a new date", () => {
  const previous = { key: "daily-posts", date: "2026-12-25", postedSlots: ["09:00"], postIds: ["old"] };
  assert.deepEqual(resetStateForDate(previous, "2026-12-26"), {
    key: "daily-posts",
    date: "2026-12-26",
    postedSlots: [],
    postIds: [],
  });
  assert.equal(resetStateForDate(previous, "2026-12-25"), previous);
});

test("config accepts four unique handles and blocks placeholder credentials for live posting", () => {
  const original = {
    BOT_ACCOUNTS_JSON: process.env.BOT_ACCOUNTS_JSON,
    BOT_POST_TIMES: process.env.BOT_POST_TIMES,
  };
  process.env.BOT_ACCOUNTS_JSON = JSON.stringify([
    { username: "Jai", email: "jai@example.test", password: "local-only" },
    { username: "Ram", email: "ram@example.test", password: "local-only" },
    { username: "Ruhiii", email: "ruhiii@example.test", password: "local-only" },
    { username: "Mohit", email: "mohit@example.test", password: "local-only" },
  ]);
  process.env.BOT_POST_TIMES = "09:00,12:00,15:00,18:00";
  try {
    const config = loadConfig();
    assert.deepEqual(config.accounts.map((account) => account.username), ["jai", "ram", "ruhiii", "mohit"]);
    assert.doesNotThrow(() => validateLiveConfig(config));
    config.accounts[2].password = "CHANGE_ME_PASSWORD_3";
    assert.throws(() => validateLiveConfig(config), /CHANGE_ME/);
  } finally {
    if (original.BOT_ACCOUNTS_JSON === undefined) delete process.env.BOT_ACCOUNTS_JSON;
    else process.env.BOT_ACCOUNTS_JSON = original.BOT_ACCOUNTS_JSON;
    if (original.BOT_POST_TIMES === undefined) delete process.env.BOT_POST_TIMES;
    else process.env.BOT_POST_TIMES = original.BOT_POST_TIMES;
  }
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
    const client = new BotApiClient("https://socialx.test/api", "private@example.test", "local-test-password");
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
