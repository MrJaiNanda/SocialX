import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Notification from "../src/models/Notification.js";
import Post from "../src/models/Post.js";
import Report from "../src/models/Report.js";
import User from "../src/models/User.js";
import { extractHashtags, extractMentionedUsernames } from "../src/services/postText.js";
import { usersMutuallyFollow } from "../src/controllers/chatController.js";

test("post text extraction normalizes unique hashtags and usernames", () => {
  assert.deepEqual(extractHashtags("Try #React, #react and #東京_2026"), [
    "react",
    "東京_2026",
  ]);
  assert.deepEqual(extractMentionedUsernames("@Jai hello @jai and @another_user"), [
    "jai",
    "another_user",
  ]);
  assert.deepEqual(extractHashtags("embedded#tag and #valid-tag"), ["valid"]);
  assert.deepEqual(extractMentionedUsernames("name@example.invalid and @valid_user"), [
    "valid_user",
  ]);
});

test("post, user, comment, report, and mention notification schemas support the new features", async () => {
  const author = new mongoose.Types.ObjectId();
  const anotherUser = new mongoose.Types.ObjectId();
  const post = new Post({
    author,
    text: "Working on #socialx",
    hashtags: ["socialx"],
    mentions: [anotherUser],
    isEdited: true,
    editedAt: new Date(),
    comments: [{
      user: author,
      text: "Updated reply",
      isEdited: true,
      editedAt: new Date(),
    }],
  });
  const user = new User({
    username: "moderation-user",
    email: "moderation-user@example.invalid",
    password: "already-hashed",
    blockedUsers: [anotherUser],
    mutedUsers: [anotherUser],
  });
  const notification = new Notification({
    recipient: anotherUser,
    actor: author,
    title: "You were mentioned",
    body: "A user mentioned you in a post.",
    url: "#/profile/example",
    tag: "mention-post-user",
    type: "mention",
  });
  const report = new Report({
    reporter: author,
    targetType: "post",
    targetId: post._id,
    reason: "Spam",
  });

  await Promise.all([
    post.validate(),
    user.validate(),
    notification.validate(),
    report.validate(),
  ]);
  assert.equal(post.comments[0].isEdited, true);
  assert.equal(notification.type, "mention");
  assert.equal(user.blockedUsers.length, 1);
  assert.equal(report.status, "open");
});

test("blocked users cannot pass the mutual-follow chat check", () => {
  const viewerId = new mongoose.Types.ObjectId();
  const targetId = new mongoose.Types.ObjectId();
  const viewer = {
    _id: viewerId,
    following: [targetId],
    blockedUsers: [targetId],
  };
  const target = {
    _id: targetId,
    following: [viewerId],
    blockedUsers: [],
  };
  assert.equal(usersMutuallyFollow(viewer, target), false);
});
