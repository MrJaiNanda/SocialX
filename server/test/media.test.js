import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanMedia,
  isSameCloudMedia,
  isValidMedia,
  parseMediaPayload,
} from "../src/services/mediaPayload.js";
import { getUploadDetails, hasSupportedSignature } from "../src/middleware/upload.js";
import { uploadMediaBuffer } from "../src/services/mediaStorage.js";
import Post from "../src/models/Post.js";
import User from "../src/models/User.js";
import Message from "../src/models/Message.js";
import mongoose from "mongoose";

test("Cloudinary media requires a secure URL, public ID, and matching resource type", () => {
  const photo = {
    type: "photo",
    url: "https://res.cloudinary.com/example/image/upload/f_auto,q_auto/photo.jpg",
    publicId: "socialx/posts/photo",
    resourceType: "image",
  };
  assert.equal(isValidMedia(photo), true);
  assert.equal(isValidMedia({ ...photo, resourceType: "raw" }), false);
  assert.deepEqual(cleanMedia(photo), photo);
  assert.equal(isSameCloudMedia(photo, { ...photo }), true);
  assert.equal(isSameCloudMedia(photo, { ...photo, publicId: "other" }), false);
});

test("legacy Base64 media is readable but not accepted for new writes by default", () => {
  const photo = { type: "photo", value: "data:image/jpeg;base64,/9j/2Q==" };
  assert.equal(isValidMedia(photo), false);
  assert.equal(isValidMedia(photo, { allowLegacy: true }), true);
});

test("multipart media payload parsing preserves null and rejects malformed JSON", () => {
  assert.equal(parseMediaPayload(undefined), undefined);
  assert.equal(parseMediaPayload("null"), null);
  assert.equal(parseMediaPayload("{broken"), false);
  assert.deepEqual(parseMediaPayload('{"type":"sticker","value":"🔥"}'), {
    type: "sticker",
    value: "🔥",
  });
});

test("upload validation enforces supported MIME types, byte limits, and signatures", () => {
  const jpeg = {
    mimetype: "image/jpeg",
    size: 4,
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
  };
  assert.deepEqual(getUploadDetails(jpeg), {
    type: "photo",
    resourceType: "image",
    maxBytes: 8 * 1024 * 1024,
  });
  assert.equal(hasSupportedSignature(jpeg), true);
  assert.equal(hasSupportedSignature({ ...jpeg, mimetype: "image/png" }), false);
  assert.equal(getUploadDetails({ ...jpeg, mimetype: "image/svg+xml" }), null);
  assert.equal(
    getUploadDetails({ ...jpeg, size: 9 * 1024 * 1024 }),
    null
  );
});

test("uploads fail clearly when Cloudinary is not configured", () => {
  const keys = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const previous = keys.map((key) => process.env[key]);
  keys.forEach((key) => delete process.env[key]);
  try {
    assert.throws(
      () => uploadMediaBuffer(Buffer.from("file"), { folder: "socialx/posts", resourceType: "image" }),
      { status: 503, message: /Cloudinary is not configured/ }
    );
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});

test("media schemas accept Cloudinary metadata and legacy fields", async () => {
  const author = new mongoose.Types.ObjectId();
  const cloudPhoto = {
    type: "photo",
    url: "https://res.cloudinary.com/example/image/upload/photo.jpg",
    publicId: "socialx/posts/photo",
    resourceType: "image",
  };
  const post = new Post({
    author,
    media: cloudPhoto,
    comments: [{ user: author, media: { type: "photo", value: "data:image/jpeg;base64,/9j/2Q==" } }],
  });
  const user = new User({
    username: "media-user",
    email: "media-user@example.invalid",
    password: "already-hashed",
    profilePhoto: cloudPhoto,
    savedPosts: [new mongoose.Types.ObjectId()],
  });
  const message = new Message({
    conversation: new mongoose.Types.ObjectId(),
    sender: author,
    media: { ...cloudPhoto, type: "document", resourceType: "raw" },
  });

  await Promise.all([post.validate(), user.validate(), message.validate()]);
  assert.equal(user.savedPosts.length, 1);
});
