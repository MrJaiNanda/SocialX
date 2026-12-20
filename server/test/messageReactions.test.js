import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import Message from "../src/models/Message.js";
import Conversation from "../src/models/Conversation.js";
import { reactToMessage } from "../src/controllers/chatController.js";

const ids = ["111111111111111111111111", "222222222222222222222222",
  "333333333333333333333333", "444444444444444444444444"];
const [viewer, peer, conversation, message] = ids;
const response = () => ({
  code: 200, body: null,
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; return this; },
});

test("message reactions add, replace and remove one reaction per person", async (t) => {
  const objectId = (id) => new mongoose.Types.ObjectId(id);
  t.mock.method(User, "findById", () => ({ select: async () => ({ _id: objectId(viewer), username: "viewer" }) }));
  t.mock.method(User, "findOne", () => ({ select: async () => ({ _id: objectId(peer), username: "peer" }) }));
  t.mock.method(User, "exists", async () => null);
  t.mock.method(Conversation, "findOne", async () => ({ _id: objectId(conversation) }));
  let previous = [{ user: objectId(peer), emoji: "🔥" }];
  const update = t.mock.method(Message, "findOneAndUpdate", async () => ({
    _id: objectId(message), sender: objectId(viewer), reactions: previous,
  }));
  const request = (emoji) => ({ userId: viewer, params: { username: "peer", messageId: message }, body: { emoji } });
  let res = response();
  await reactToMessage(request("👍"), res);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.reactions.map((r) => [String(r.user), r.emoji]), [[peer, "🔥"], [viewer, "👍"]]);
  const [filter, pipeline] = update.mock.calls[0].arguments;
  assert.equal(filter._id, message);
  assert.equal(String(filter.conversation), conversation);
  assert.ok(pipeline[0].$set.reactions.$let);
  previous = res.body.reactions;
  res = response();
  await reactToMessage(request("😂"), res);
  assert.deepEqual(res.body.reactions.map((r) => r.emoji), ["🔥", "😂"]);
  previous = res.body.reactions;
  res = response();
  await reactToMessage(request("😂"), res);
  assert.deepEqual(res.body.reactions.map((r) => r.emoji), ["🔥"]);
  res = response();
  await reactToMessage(request("invalid"), res);
  assert.equal(res.code, 400);
  assert.equal(update.mock.callCount(), 3);
});

test("reaction schema accepts supported emoji without extra subdocument IDs", () => {
  const doc = new Message({ conversation, sender: viewer, reactions: [{ user: peer, emoji: "👍" }] });
  assert.equal(doc.validateSync(), undefined);
  assert.equal(doc.toObject().reactions[0]._id, undefined);
  doc.reactions[0].emoji = "invalid";
  assert.ok(doc.validateSync());
});
