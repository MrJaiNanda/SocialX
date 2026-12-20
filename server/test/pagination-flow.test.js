import test from "node:test";
import assert from "node:assert/strict";
import User from "../src/models/User.js";
import Post from "../src/models/Post.js";
import Message from "../src/models/Message.js";
import Conversation from "../src/models/Conversation.js";
import { getFeed } from "../src/controllers/postController.js";
import { getConversation, markMessagesRead } from "../src/controllers/chatController.js";

const id = (n) => n.toString(16).padStart(24, "0");
const items = (count) => Array.from({ length: count }, (_, i) => ({
  _id: id(i + 1), createdAt: new Date("2026-01-01T00:00:00Z"), comments: [],
}));
const query = (value) => ({
  select() { return this; }, sort() { return this; }, limit() { return this; },
  populate() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; } });
const pageFrom = (all, filter, size) => {
  const boundary = filter.$or?.[1] || filter.$and?.[0]?.$or?.[1];
  return query(all.filter((item) => !boundary || item._id < boundary._id.$lt)
    .sort((a, b) => b._id.localeCompare(a._id)).slice(0, size));
};

test("feed pages include every post once when timestamps match", async (t) => {
  const viewer = { _id: id(100), following: [id(101)], blockedUsers: [], mutedUsers: [], savedPosts: [] };
  t.mock.method(User, "findById", () => query(viewer));
  t.mock.method(User, "find", () => query([]));
  const all = items(65);
  t.mock.method(Post, "find", (filter) => pageFrom(all, filter, 31));
  let cursor;
  const found = [];
  do {
    const res = response();
    await getFeed({ userId: viewer._id, query: { feed: "following", cursor } }, res);
    assert.equal(res.statusCode, 200);
    found.push(...res.body.posts.map((post) => post._id));
    cursor = res.body.nextCursor;
  } while (cursor);
  assert.deepEqual(found, all.map((item) => item._id).reverse());
});

test("chat returns newest messages first across pages and displays each page chronologically", async (t) => {
  const viewer = { _id: id(100), blockedUsers: [] };
  const peer = { _id: id(101), username: "peer", blockedUsers: [] };
  viewer._id = { toString: () => id(100), equals: () => false };
  t.mock.method(User, "findById", () => query(viewer));
  t.mock.method(User, "findOne", () => query(peer));
  t.mock.method(User, "exists", () => Promise.resolve(null));
  t.mock.method(Conversation, "findOne", () => Promise.resolve({ _id: id(102), participantKey: [id(100), id(101)].join(":") }));
  const all = items(125);
  t.mock.method(Message, "find", (filter) => pageFrom(all, filter, 51));
  let cursor;
  const pages = [];
  do {
    const res = response();
    await getConversation({ userId: id(100), params: { username: "peer" }, query: { cursor } }, res);
    assert.equal(res.statusCode, 200);
    pages.push(res.body.messages.map((message) => message._id));
    cursor = res.body.nextCursor;
  } while (cursor);
  assert.equal(pages[0].at(-1), id(125));
  assert.deepEqual(pages.flatMap((page) => page.reverse()), all.map((item) => item._id).reverse());
});

test("read status updates only the requested unread messages", async (t) => {
  t.mock.method(User, "findById", () => query({ _id: id(100) }));
  t.mock.method(User, "findOne", () => query({ _id: id(101) }));
  t.mock.method(User, "exists", () => Promise.resolve(null));
  t.mock.method(Conversation, "findOne", () => Promise.resolve({ _id: id(102) }));
  const requested = [id(1), id(2)];
  t.mock.method(Message, "find", (filter) => {
    assert.deepEqual(filter._id.$in, requested);
    assert.equal(filter.conversation, id(102));
    return { distinct: () => Promise.resolve([id(2)]) };
  });
  let update;
  t.mock.method(Message, "updateMany", (...args) => { update = args; return Promise.resolve(); });
  const res = response();
  await markMessagesRead({ userId: id(100), params: { username: "peer" }, body: { messageIds: requested } }, res);
  assert.deepEqual(update, [{ _id: { $in: [id(2)] } }, { $addToSet: { readBy: id(100) } }]);
  assert.deepEqual(res.body.messageIds, [id(2)]);
});
