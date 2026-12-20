import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Post from "../src/models/Post.js";
import { addComment } from "../src/controllers/postController.js";

test("comments retain their parent ID and legacy comments remain roots", () => {
  const parentId = new mongoose.Types.ObjectId();
  const post = new Post({ author: new mongoose.Types.ObjectId(), comments: [
    { _id: parentId, user: new mongoose.Types.ObjectId(), text: "Root" },
    { user: new mongoose.Types.ObjectId(), text: "Reply", parentId },
  ] });
  assert.equal(post.comments[0].parentId, null);
  assert.equal(String(post.comments[1].parentId), String(parentId));
  assert.equal(post.validateSync(), undefined);
});

test("a reply cannot target a missing comment or another reply", async (t) => {
  const replyId = new mongoose.Types.ObjectId();
  const post = new Post({ author: new mongoose.Types.ObjectId(), comments: [
    { _id: replyId, user: new mongoose.Types.ObjectId(), text: "Reply", parentId: new mongoose.Types.ObjectId() },
  ] });
  t.mock.method(Post, "findById", () => Promise.resolve(post));
  const moderation = await import("../src/models/User.js");
  t.mock.method(moderation.default, "exists", () => Promise.resolve(null));
  for (const parentId of [String(replyId), String(new mongoose.Types.ObjectId())]) {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await addComment({ params: { id: String(post._id) }, userId: String(post.author),
      body: { text: "Nested reply", media: "null", parentId } }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /top level/);
  }
});

test("a reply is saved under its top level comment", async (t) => {
  const { default: User } = await import("../src/models/User.js");
  const viewer = new mongoose.Types.ObjectId();
  const post = new Post({ author: viewer, comments: [
    { user: viewer, text: "Root" },
  ] });
  const parentId = String(post.comments[0]._id);
  t.mock.method(Post, "findById", () => Promise.resolve(post));
  t.mock.method(User, "exists", () => Promise.resolve(null));
  t.mock.method(User, "findById", () => ({ select: () => Promise.resolve({ blockedUsers: [], mutedUsers: [] }) }));
  t.mock.method(User, "find", () => ({ select: () => Promise.resolve([]) }));
  t.mock.method(post, "save", () => Promise.resolve(post));
  t.mock.method(post, "populate", () => Promise.resolve(post));
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await addComment({ params: { id: String(post._id) }, userId: String(viewer),
    body: { text: "Thread reply", media: "null", parentId } }, res);
  assert.equal(res.code, 201);
  assert.equal(String(post.comments[1].parentId), parentId);
  assert.equal(res.body.comments[1].text, "Thread reply");
});
