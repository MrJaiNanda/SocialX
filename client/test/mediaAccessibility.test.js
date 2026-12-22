import test from "node:test";
import assert from "node:assert/strict";
import { createMediaFormData, isWebVtt } from "../src/utils/media.js";

test("media accessibility metadata survives local uploads and existing attachment edits", () => {
  const captionsVtt = "WEBVTT\n\n00:00.000 --> 00:02.000\nHello world\n";
  assert.equal(isWebVtt(captionsVtt), true);
  assert.equal(isWebVtt("WEBVTT\nNo cues"), false);
  const file = new File(["video"], "video.mp4", { type: "video/mp4" });
  const media = { type: "video", isLocal: true, file, description: "A wave", transcript: "Hello world", captionsVtt, captionLanguage: "en" };
  const upload = createMediaFormData("hello", media);
  assert.equal(upload.get("file").name, "video.mp4");
  assert.equal(JSON.parse(upload.get("mediaAccessibility")).captionsVtt, captionsVtt);
  const existing = { type: "photo", url: "https://example.com/photo.jpg", publicId: "photo", resourceType: "image", description: "A tree" };
  assert.equal(JSON.parse(createMediaFormData("edit", existing).get("media")).description, "A tree");
  const legacy = { type: "photo", value: "data:image/jpeg;base64,/9j/2Q==", description: "A tree" };
  assert.equal(JSON.parse(createMediaFormData("edit", legacy, { preserveLegacyMedia: true }).get("mediaAccessibility")).description, "A tree");
});
