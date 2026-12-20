import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import { extractMentionedUsernames } from "../src/services/postText.js";
import { resolveTaggedUsers } from "../src/controllers/postController.js";

test("typed mentions are unique and ignore email addresses", () => {
  assert.deepEqual(extractMentionedUsernames("Hi @Alex and @alex, email a@example.com"), ["alex"]);
});

test("selected tags are deduplicated and omit the author", async (t) => {
  const author = new mongoose.Types.ObjectId();
  const tagged = new mongoose.Types.ObjectId();
  t.mock.method(User, "findById", () => ({ select: () => Promise.resolve({ blockedUsers: [], mutedUsers: [] }) }));
  t.mock.method(User, "find", (filter) => ({ select: () => Promise.resolve(
    filter._id?.$in ? [{ _id: tagged, username: "alex" }] : []
  ) }));
  const users = await resolveTaggedUsers(JSON.stringify([String(author), String(tagged), String(tagged)]), author);
  assert.deepEqual(users.map((user) => String(user._id)), [String(tagged)]);
});

test("invalid or unavailable tags are rejected", async (t) => {
  await assert.rejects(resolveTaggedUsers("broken", "author"), { status: 400 });
  await assert.rejects(resolveTaggedUsers('["invalid"]', "author"), { status: 400 });
  t.mock.method(User, "findById", () => ({ select: () => Promise.resolve({ blockedUsers: [], mutedUsers: [] }) }));
  t.mock.method(User, "find", () => ({ select: () => Promise.resolve([]) }));
  await assert.rejects(resolveTaggedUsers(JSON.stringify([String(new mongoose.Types.ObjectId())]), "author"), { status: 400 });
});
