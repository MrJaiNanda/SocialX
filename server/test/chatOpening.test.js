import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import Conversation from "../src/models/Conversation.js";
import Message from "../src/models/Message.js";
import { getConversation, sendMessage } from "../src/controllers/chatController.js";

const id = (n) => new mongoose.Types.ObjectId(n.toString(16).padStart(24, "0"));
const response = () => ({
  code: 200,
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; return this; },
});
const selected = (value) => ({ select: async () => value });

test("a viewer can open and send to a second person after an existing chat", async (t) => {
  const viewer = { _id: id(1), username: "viewer" };
  const peers = { alex: { _id: id(2), username: "alex" }, sam: { _id: id(3), username: "sam" } };
  let notifying = false;
  t.mock.method(User, "findById", () => selected(notifying ? null : viewer));
  t.mock.method(User, "findOne", (filter) => selected(
    Object.values(peers).find((peer) => filter.username.test(peer.username))
  ));
  t.mock.method(User, "exists", async () => null);
  const conversations = [];
  t.mock.method(Conversation, "findOne", async (filter) => conversations.find((entry) =>
    filter.participantKey ? entry.participantKey === filter.participantKey :
      filter.participants.$all.every((person) => entry.participants.some((id) => String(id) === String(person)))
  ) || null);
  t.mock.method(Conversation, "create", async (data) => {
    const conversation = { ...data, _id: id(10 + conversations.length), async save() {} };
    conversations.push(conversation);
    return conversation;
  });
  t.mock.method(Message, "find", () => ({
    sort() { return this; }, limit() { return this; }, populate: async () => [],
  }));
  t.mock.method(Message, "create", async (data) => {
    notifying = true;
    return { ...data, _id: id(20), createdAt: new Date() };
  });
  t.mock.method(Message, "findById", () => ({
    populate: async () => ({ _id: id(20), sender: viewer, text: "Hello" }),
  }));
  const request = (username) => ({ userId: String(viewer._id), params: { username }, query: {}, body: { text: "Hello" } });
  for (const username of ["alex", "sam"]) {
    const res = response();
    await getConversation(request(username), res);
    assert.equal(res.code, 200);
    assert.equal(res.body.conversation.peer.username, username);
  }
  const sent = response();
  await sendMessage(request("sam"), sent);
  assert.equal(sent.code, 201);
  assert.equal(sent.body.message.text, "Hello");
  assert.equal(conversations.length, 2);
  assert.notEqual(conversations[0].participantKey, conversations[1].participantKey);
});
