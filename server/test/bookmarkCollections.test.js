import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import Post from "../src/models/Post.js";
import {
  listCollections, createCollection, renameCollection, deleteCollection, setCollectionPost, getCollectionPosts,
} from "../src/controllers/bookmarkCollectionController.js";

const id = (n) => n.toString(16).padStart(24, "0");
const response = () => ({
  code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; },
});

test("collections list counts and membership without returning post IDs", async (t) => {
  const user = new User({ bookmarkCollections: [{ _id: id(2), name: "Reading", nameKey: "reading", postIds: [id(3)] }] });
  t.mock.method(User, "findById", () => ({ select: async () => user }));
  const res = response();
  await listCollections({ userId: id(1), query: { postId: id(3) } }, res);
  assert.equal(res.body.collections[0].count, 1);
  assert.equal(res.body.collections[0].containsPost, true);
  assert.equal(res.body.collections[0].postIds, undefined);
});

test("create validates names and uses a normalized unique name", async (t) => {
  let filter, update;
  t.mock.method(User, "findOneAndUpdate", async (f, u) => { filter = f; update = u; return {}; });
  let res = response();
  await createCollection({ userId: id(1), body: { name: "  Reading   List " } }, res);
  assert.equal(res.code, 201);
  assert.equal(res.body.collection.name, "Reading List");
  assert.equal(filter["bookmarkCollections.nameKey"].$ne, "reading list");
  assert.equal(update.$push.bookmarkCollections.postIds.length, 0);
  res = response();
  await createCollection({ userId: id(1), body: { name: " " } }, res);
  assert.equal(res.code, 400);
});

test("rename and delete target the requested collection", async (t) => {
  const user = new User({ bookmarkCollections: [{ _id: id(2), name: "New", nameKey: "new", postIds: [] }] });
  t.mock.method(User, "findOneAndUpdate", async () => user);
  let filter, update;
  t.mock.method(User, "updateOne", async (f, u) => { filter = f; update = u; return { matchedCount: 1 }; });
  const req = { userId: id(1), params: { collectionId: id(2) }, body: { name: "New" } };
  let res = response();
  await renameCollection(req, res);
  assert.equal(res.body.collection.name, "New");
  res = response();
  await deleteCollection(req, res);
  assert.equal(filter._id, id(1));
  assert.equal(update.$pull.bookmarkCollections._id, id(2));
});

test("adding a post also saves it, removing it keeps the bookmark", async (t) => {
  t.mock.method(Post, "findById", () => ({ select: async () => ({ author: id(4) }) }));
  t.mock.method(User, "exists", async () => null);
  const update = t.mock.method(User, "updateOne", async () => ({ matchedCount: 1 }));
  const req = { userId: id(1), params: { collectionId: id(2), postId: id(3) } };
  let res = response();
  await setCollectionPost({ ...req, method: "PUT" }, res);
  assert.equal(res.body.containsPost, true);
  assert.equal(update.mock.calls[0].arguments[1].$addToSet.savedPosts, id(3));
  res = response();
  await setCollectionPost({ ...req, method: "DELETE" }, res);
  assert.equal(res.body.containsPost, false);
  assert.equal(update.mock.calls[1].arguments[1].$pull.savedPosts, undefined);
});

test("invalid collection IDs and pages are rejected", async () => {
  for (const req of [
    { params: { collectionId: "bad" }, query: {} },
    { params: { collectionId: id(2) }, query: { page: "-1" } },
  ]) {
    const res = response();
    await getCollectionPosts(req, res);
    assert.equal(res.code, 400);
  }
});
