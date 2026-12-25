import test from "node:test";
import assert from "node:assert/strict";
import { composePost } from "../content.js";
import { dueSlots, localDateKey, localTime } from "../scheduler.js";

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
