import test from "node:test";
import assert from "node:assert/strict";
import { cleanMedia, isWebVtt, mediaAccessibility } from "../src/services/mediaPayload.js";
import Post from "../src/models/Post.js";
import Message from "../src/models/Message.js";
import mongoose from "mongoose";

const captionsVtt = "WEBVTT\n\n00:00.000 --> 00:02.000\nHello world\n";

test("media accessibility metadata is preserved and bounded", async () => {
  const video = { type: "video", url: "https://example.com/video.mp4", publicId: "video", resourceType: "video",
    description: "  A waving person  ", transcript: "Hello world", captionsVtt, captionLanguage: "en" };
  assert.equal(isWebVtt(captionsVtt), true);
  assert.equal(isWebVtt("Hello world"), false);
  const cleaned = cleanMedia(video);
  assert.equal(cleaned.description, "A waving person");
  assert.equal(cleaned.captionsVtt, captionsVtt);
  assert.equal(mediaAccessibility({ type: "photo", description: "x".repeat(400) }).description.length, 300);
  assert.equal(mediaAccessibility({ type: "audio", transcript: "x".repeat(5000) }).transcript.length, 4000);
  assert.equal(mediaAccessibility({ type: "video", captionsVtt: "invalid" }).captionsVtt, "");
  assert.deepEqual(cleanMedia({ type: "sticker", value: "🔥" }), { type: "sticker", value: "🔥" });
  const id = new mongoose.Types.ObjectId();
  const post = new Post({ author: id, media: cleaned, comments: [{ user: id, media: cleaned }] });
  const message = new Message({ conversation: id, sender: id, media: cleaned });
  await Promise.all([post.validate(), message.validate()]);
  assert.equal(post.toObject().comments[0].media.captionsVtt, captionsVtt);
  assert.equal(message.toObject().media.transcript, "Hello world");
});
