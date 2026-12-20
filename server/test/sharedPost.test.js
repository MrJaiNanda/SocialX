import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Post from "../src/models/Post.js";
import User from "../src/models/User.js";
import { getPost } from "../src/controllers/postController.js";

test("shared post returns its comments, tags and saved state", async (t) => {
  const viewer = new mongoose.Types.ObjectId();
  const post = new Post({ author: new mongoose.Types.ObjectId(), text: "Shared",
    taggedUsers: [new mongoose.Types.ObjectId()],
    comments: [{ user: viewer, text: "Reply" }] });
  t.mock.method(User, "findById", (id) => ({ select: () => Promise.resolve({
    blockedUsers: [], mutedUsers: [], savedPosts: [post._id],
  }) }));
  t.mock.method(User, "find", () => ({ select: () => Promise.resolve([]) }));
  t.mock.method(Post, "findOne", () => {
    const query = { populate() { return this; }, then(resolve, reject) { return Promise.resolve(post).then(resolve, reject); } };
    return query;
  });
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await getPost({ params: { id: String(post._id) }, userId: String(viewer) }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.post.text, "Shared");
  assert.equal(res.body.post.comments[0].text, "Reply");
  assert.equal(res.body.post.taggedUsers.length, 1);
  assert.equal(res.body.post.isBookmarked, true);
});

test("an invalid shared post link returns not found", async () => {
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await getPost({ params: { id: "invalid" }, userId: "viewer" }, res);
  assert.equal(res.code, 404);
});
