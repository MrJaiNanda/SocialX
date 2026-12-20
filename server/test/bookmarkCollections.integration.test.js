import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import Post from "../src/models/Post.js";
import {
  listCollections, createCollection, renameCollection, deleteCollection, setCollectionPost, getCollectionPosts,
} from "../src/controllers/bookmarkCollectionController.js";
import { toggleBookmark, deletePost } from "../src/controllers/postController.js";

const uri = process.env.MONGO_TEST_URI;
const localUri = uri && /^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/.test(uri);
const response = () => ({
  code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; },
});
async function invoke(handler, request, expected = 200) {
  const res = response();
  await handler(request, res);
  assert.equal(res.code, expected, JSON.stringify(res.body));
  return res.body;
}

test("bookmark collections persist through their full lifecycle in MongoDB", { skip: !localUri }, async () => {
  const dbName = `socialx_bookmark_test_${randomUUID().replaceAll("-", "")}`;
  await mongoose.connect(uri, { dbName });
  try {
    const viewer = await User.create({ username: "viewer", email: "viewer@example.test", password: "test" });
    const author = await User.create({ username: "author", email: "author@example.test", password: "test" });
    const posts = await Post.insertMany(Array.from({ length: 21 }, (_, index) => ({
      author: author._id, text: `Post ${index}`,
    })));
    const userId = String(viewer._id);
    const { collection } = await invoke(createCollection, { userId, body: { name: " Reading " } }, 201);
    await invoke(createCollection, { userId, body: { name: "reading" } }, 409);
    const collectionId = String(collection._id);
    await invoke(renameCollection, { userId, params: { collectionId }, body: { name: "Articles" } });
    for (const post of posts) {
      await invoke(setCollectionPost, { userId, method: "PUT", params: { collectionId, postId: String(post._id) } });
    }
    const postId = String(posts[0]._id);
    await invoke(setCollectionPost, { userId, method: "PUT", params: { collectionId, postId } });
    const listed = await invoke(listCollections, { userId, query: { postId } });
    assert.equal(listed.collections[0].name, "Articles");
    assert.equal(listed.collections[0].count, 21);
    assert.equal(listed.collections[0].containsPost, true);
    const first = await invoke(getCollectionPosts, { userId, params: { collectionId }, query: { page: "1" } });
    const second = await invoke(getCollectionPosts, { userId, params: { collectionId }, query: { page: "2" } });
    assert.equal(first.posts.length, 20);
    assert.equal(first.hasMore, true);
    assert.equal(second.posts.length, 1);
    assert.equal(new Set([...first.posts, ...second.posts].map((post) => String(post._id))).size, 21);
    await invoke(setCollectionPost, { userId, method: "DELETE", params: { collectionId, postId } });
    assert.ok((await User.findById(userId).select("savedPosts")).savedPosts.some((id) => String(id) === postId));
    await invoke(setCollectionPost, { userId, method: "PUT", params: { collectionId, postId } });
    const unsaved = await invoke(toggleBookmark, { userId, params: { id: postId } });
    assert.equal(unsaved.isBookmarked, false);
    assert.equal((await invoke(listCollections, { userId, query: { postId } })).collections[0].containsPost, false);
    await invoke(deletePost, { userId: String(author._id), params: { id: String(posts[1]._id) } });
    assert.equal((await invoke(listCollections, { userId, query: {} })).collections[0].count, 19);
    await invoke(deleteCollection, { userId, params: { collectionId } });
    assert.deepEqual((await invoke(listCollections, { userId, query: {} })).collections, []);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
