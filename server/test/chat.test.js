import test from "node:test";
import assert from "node:assert/strict";
import { usersMutuallyFollow, validateMedia } from "../src/controllers/chatController.js";

const id = (value) => ({ toString: () => value });

test("mutual follow requires both users to follow each other", () => {
  const viewer = { _id: id("viewer"), following: [id("target")] };
  const target = { _id: id("target"), following: [id("viewer")] };
  assert.equal(usersMutuallyFollow(viewer, target), true);

  target.following = [];
  assert.equal(usersMutuallyFollow(viewer, target), false);
});

test("media validation accepts supported attachments and rejects unsafe GIF URLs", () => {
  assert.equal(validateMedia(null), null);
  assert.deepEqual(validateMedia({ type: "gif", value: "https://media.giphy.com/test.gif" }), {
    type: "gif",
    value: "https://media.giphy.com/test.gif",
  });
  assert.equal(validateMedia({ type: "gif", value: "javascript:alert(1)" }), false);
  assert.equal(validateMedia({ type: "audio", value: "data:audio/webm;base64,UklGRg==" }).type, "audio");
  assert.equal(validateMedia({ type: "photo", value: "not-an-image" }), false);
});
