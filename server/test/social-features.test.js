import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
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
  const previousProvider = process.env.EMAIL_PROVIDER;
  const previousApiKey = process.env.RESEND_API_KEY;
  const previousEmailFrom = process.env.EMAIL_FROM;
  const previousSmtpFrom = process.env.SMTP_FROM;
  const previousFetch = globalThis.fetch;
  let request;

  process.env.EMAIL_PROVIDER = "resend";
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
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
    if (previousApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousApiKey;
    if (previousEmailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousEmailFrom;
    if (previousSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousSmtpFrom;
  }
});

test("signup OTP delivery uses Gmail OAuth and Gmail send APIs over HTTPS", async () => {
  const previousEnvironment = Object.fromEntries(
    [
      "EMAIL_PROVIDER",
      "GMAIL_USER",
      "GMAIL_CLIENT_ID",
      "GMAIL_CLIENT_SECRET",
      "GMAIL_REFRESH_TOKEN",
      "EMAIL_FROM",
      "SMTP_FROM",
    ].map((key) => [key, process.env[key]])
  );
  const previousFetch = globalThis.fetch;
  const requests = [];
  process.env.EMAIL_PROVIDER = "gmail-api";
  process.env.GMAIL_USER = "socialx.notifications@gmail.com";
  process.env.GMAIL_CLIENT_ID = "test-client-id";
  process.env.GMAIL_CLIENT_SECRET = "test-client-secret";
  process.env.GMAIL_REFRESH_TOKEN = "test-refresh-token";
  process.env.EMAIL_FROM = "SocialX <unverified-resend-sender@example.invalid>";
  delete process.env.SMTP_FROM;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "test-access-token" });
    }
    if (url === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send") {
      return Response.json({ id: "test-message-id" });
    }
    throw new Error(`Unexpected email API URL: ${url}`);
  };

  try {
    assert.equal(await sendSignupOtp("recipient@example.invalid", "654321"), true);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "https://oauth2.googleapis.com/token");
    assert.equal(requests[0].options.method, "POST");
    assert.equal(
      requests[0].options.headers["Content-Type"],
      "application/x-www-form-urlencoded"
    );
    assert.deepEqual(
      Object.fromEntries(new URLSearchParams(requests[0].options.body)),
      {
        client_id: "test-client-id",
        client_secret: "test-client-secret",
        refresh_token: "test-refresh-token",
        grant_type: "refresh_token",
      }
    );
    assert.equal(
      requests[1].options.headers.Authorization,
      "Bearer test-access-token"
    );
    const raw = JSON.parse(requests[1].options.body).raw;
    const message = Buffer.from(raw, "base64url").toString("utf8");
    assert.match(message, /From: SocialX <socialx\.notifications@gmail\.com>/);
    assert.doesNotMatch(message, /unverified-resend-sender/);
    assert.match(message, /To: recipient@example\.invalid/);
    assert.match(message, /Your SocialX verification code is 654321/);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("signup OTP defaults to SMTP even when a Resend API key exists", async () => {
  const previousProvider = process.env.EMAIL_PROVIDER;
  const previousApiKey = process.env.RESEND_API_KEY;
  const previousEmailFrom = process.env.EMAIL_FROM;
  const previousSmtpHost = process.env.SMTP_HOST;
  const previousSmtpPort = process.env.SMTP_PORT;
  const previousSmtpUser = process.env.SMTP_USER;
  const previousSmtpPass = process.env.SMTP_PASS;
  const previousSmtpFrom = process.env.SMTP_FROM;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  delete process.env.EMAIL_PROVIDER;
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.NODE_ENV = "production";
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PORT;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  delete process.env.SMTP_FROM;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("Resend must not be used by default.");
  };

  try {
    assert.equal(await sendSignupOtp("user@example.invalid", "123456"), false);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries({
      EMAIL_PROVIDER: previousProvider,
      RESEND_API_KEY: previousApiKey,
      EMAIL_FROM: previousEmailFrom,
      SMTP_HOST: previousSmtpHost,
      SMTP_PORT: previousSmtpPort,
      SMTP_USER: previousSmtpUser,
      SMTP_PASS: previousSmtpPass,
      SMTP_FROM: previousSmtpFrom,
      NODE_ENV: previousNodeEnv,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("signup OTP sends through the configured SMTP transport", async () => {
  const previousEnvironment = Object.fromEntries(
    [
      "EMAIL_PROVIDER",
      "RESEND_API_KEY",
      "EMAIL_FROM",
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_SECURE",
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_FROM",
      "NODE_ENV",
    ].map((key) => [key, process.env[key]])
  );
  let smtpData = "";
  let dataMode = false;
  const smtpServer = net.createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 socialx-test.local ESMTP ready\r\n");
    let input = "";
    socket.on("data", (chunk) => {
      input += chunk;
      while (input.includes("\r\n")) {
        const lineEnd = input.indexOf("\r\n");
        const line = input.slice(0, lineEnd);
        input = input.slice(lineEnd + 2);
        if (dataMode) {
          if (line === ".") {
            dataMode = false;
            socket.write("250 2.0.0 queued\r\n");
          } else {
            smtpData += `${line}\n`;
          }
          continue;
        }
        if (/^EHLO /i.test(line) || /^HELO /i.test(line)) {
          socket.write("250-socialx-test.local\r\n250 AUTH PLAIN LOGIN\r\n");
        } else if (/^AUTH PLAIN /i.test(line)) {
          socket.write("235 2.7.0 authenticated\r\n");
        } else if (/^AUTH LOGIN/i.test(line)) {
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (/^(MAIL FROM|RCPT TO):/i.test(line)) {
          socket.write("250 2.1.0 accepted\r\n");
        } else if (/^DATA$/i.test(line)) {
          dataMode = true;
          socket.write("354 end with <CRLF>.<CRLF>\r\n");
        } else if (line === "socialx-test-user") {
          socket.write("334 UGFzc3dvcmQ6\r\n");
        } else if (line === "socialx-test-password") {
          socket.write("235 2.7.0 authenticated\r\n");
        } else if (/^QUIT$/i.test(line)) {
          socket.write("221 2.0.0 bye\r\n");
          socket.end();
        } else {
          socket.write("250 2.0.0 ok\r\n");
        }
      }
    });
  });

  try {
    await new Promise((resolve, reject) => {
      smtpServer.once("error", reject);
      smtpServer.listen(0, "127.0.0.1", resolve);
    });
    const { port } = smtpServer.address();
    process.env.EMAIL_PROVIDER = "smtp";
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(port);
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_USER = "socialx-test-user";
    process.env.SMTP_PASS = "socialx-test-password";
    process.env.SMTP_FROM = "SocialX Test <noreply@example.invalid>";
    process.env.NODE_ENV = "production";
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

    assert.equal(await sendSignupOtp("signup-user@example.invalid", "654321"), true);
    assert.match(smtpData, /To: signup-user@example\.invalid/i);
    assert.match(smtpData, /SocialX verification code is 654321/);
  } finally {
    await new Promise((resolve) => smtpServer.close(resolve));
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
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
