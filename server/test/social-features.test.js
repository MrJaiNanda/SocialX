import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Notification from "../src/models/Notification.js";
import PendingSignup from "../src/models/PendingSignup.js";
import Post from "../src/models/Post.js";
import Report from "../src/models/Report.js";
import Conversation from "../src/models/Conversation.js";
import User from "../src/models/User.js";
import { extractHashtags, extractMentionedUsernames } from "../src/services/postText.js";
import { usersMutuallyFollow } from "../src/controllers/chatController.js";
import {
  getSignupOtpRetryAfterSeconds,
  sendSignupOtp,
} from "../src/controllers/authController.js";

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

test("pending signup records hold only OTP hashes and expire by TTL", async () => {
  const pendingSignup = new PendingSignup({
    name: "SocialX User",
    username: "socialx_user",
    email: "socialx-user@example.invalid",
    passwordHash: "bcrypt-hash",
    otpSalt: "random-salt",
    otpHash: "sha256-hash",
    otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    lastSentAt: new Date(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  await pendingSignup.validate();
  assert.equal(pendingSignup.otp, undefined);
  assert.ok(PendingSignup.schema.indexes().some(([index, options]) =>
    index.expiresAt === 1 && options.expireAfterSeconds === 0
  ));
});

test("signup OTP cooldown applies only while a code remains valid", () => {
  const now = new Date();
  const pendingSignup = {
    lastSentAt: new Date(now.getTime() - 15_000),
    otpExpiresAt: new Date(now.getTime() + 9 * 60 * 1000),
  };
  assert.equal(getSignupOtpRetryAfterSeconds(pendingSignup, now), 45);
  pendingSignup.otpExpiresAt = new Date(now.getTime() - 1);
  assert.equal(getSignupOtpRetryAfterSeconds(pendingSignup, now), 0);
});

test("signup OTP delivery uses the Resend HTTPS API when configured", async () => {
  const previousApiKey = process.env.RESEND_API_KEY;
  const previousEmailFrom = process.env.EMAIL_FROM;
  const previousSmtpFrom = process.env.SMTP_FROM;
  const previousFetch = globalThis.fetch;
  let request;

  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.EMAIL_FROM = "SocialX <noreply@example.invalid>";
  delete process.env.SMTP_FROM;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 200 };
  };

  try {
    assert.equal(await sendSignupOtp("user@example.invalid", "123456"), true);
    assert.equal(request.url, "https://api.resend.com/emails");
    assert.equal(request.options.headers.Authorization, "Bearer test-resend-key");
    assert.deepEqual(JSON.parse(request.options.body), {
      from: "SocialX <noreply@example.invalid>",
      to: ["user@example.invalid"],
      subject: "Verify your SocialX account",
      text: "Your SocialX verification code is 123456. It expires in 10 minutes. If you did not request this, you can ignore this email.",
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousApiKey;
    if (previousEmailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousEmailFrom;
    if (previousSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousSmtpFrom;
  }
});

test("verified signup and notifications support activity read state", async () => {
  const author = new mongoose.Types.ObjectId();
  const recipient = new mongoose.Types.ObjectId();
  const user = new User({
    username: "verified-user",
    email: "verified-user@example.invalid",
    password: "already-hashed",
    isEmailVerified: true,
    emailVerified: true,
  });
  const likeNotification = new Notification({
    recipient,
    actor: author,
    title: "New like",
    body: "A user liked your post.",
    url: "#/",
    tag: "like-post-user",
    type: "like",
    post: new mongoose.Types.ObjectId(),
  });
  const commentNotification = new Notification({
    recipient,
    actor: author,
    title: "New comment",
    body: "A user commented on your post.",
    url: "#/",
    tag: "comment-post-user",
    type: "comment",
    readAt: new Date(),
  });
  const conversation = new Conversation({
    participants: [author, recipient],
  });

  await Promise.all([
    user.validate(),
    likeNotification.validate(),
    commentNotification.validate(),
    conversation.validate(),
  ]);
  assert.equal(user.isEmailVerified, true);
  assert.equal(likeNotification.readAt, null);
  assert.ok(likeNotification.post);
  assert.equal(commentNotification.type, "comment");
  assert.equal(conversation.participantKey, [author, recipient].map(String).sort().join(":"));
  assert.ok(Conversation.schema.indexes().some(([index, options]) =>
    index.participantKey === 1 && options.unique
  ));
});
