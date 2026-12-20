import test from "node:test";
import assert from "node:assert/strict";
import { groupActivity } from "../src/utils/groupActivity.js";
import { getActivityText } from "../src/utils/messageDisplay.js";

const item = (id, type, actor, post, day = 19) => ({
  _id: id, type, actor: actor ? { _id: actor, username: actor } : null,
  post: post ? { _id: post } : null, createdAt: new Date(2026, 11, day, 12).toISOString(),
});

test("activity groups matching posts and days while preserving order and distinct actors", () => {
  const groups = groupActivity([
    item("1", "like", "alex", "p1"), item("2", "comment", "sam", "p1"),
    item("3", "like", "sam", "p1"), item("4", "like", "alex", "p1"),
    item("5", "like", "lee", "p2"), item("6", "like", "lee", "p1", 18),
  ]);
  assert.deepEqual(groups.map((group) => group.items.map((entry) => entry._id)),
    [["1", "3", "4"], ["2"], ["5"], ["6"]]);
  assert.deepEqual(groups[0].actors.map((actor) => actor._id), ["alex", "sam"]);
});

test("messages, reactions and mentions remain individually accessible", () => {
  const entries = ["message", "message", "reaction", "reaction", "mention", "mention"]
    .map((type, index) => item(String(index), type, "alex", "p1"));
  assert.equal(groupActivity(entries).length, 6);
  assert.equal(groupActivity([item("a", "follow", "alex"), item("b", "follow", "sam")]).length, 1);
  assert.deepEqual(getActivityText({ type: "reaction", actor: { username: "alex" } }),
    { username: "alex", action: "reacted to your message" });
});
