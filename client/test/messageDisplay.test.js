import test from "node:test";
import assert from "node:assert/strict";
import { formatMessageDate, getActivityText, getChatSendError } from "../src/utils/messageDisplay.js";

test("chat timestamps include a date and time in the selected locale", () => {
  const date = "2026-12-19T14:30:00Z";
  for (const locale of ["en-US", "en-GB"]) {
    const expected = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium", timeStyle: "short",
    }).format(new Date(date));
    assert.equal(formatMessageDate(date, locale), expected);
  }
});

test("message activity never uses the message body as its label", () => {
  const notification = { type: "message", body: "Private message", title: "Private message" };
  assert.deepEqual(getActivityText(notification), { username: undefined, action: "sent you a message" });
  assert.deepEqual(getActivityText({ ...notification, actor: { username: "alex" } }), {
    username: "alex", action: "sent you a message",
  });
});

test("other activity types retain their labels", () => {
  assert.deepEqual(getActivityText({ type: "like", actor: { username: "alex" } }), {
    username: "alex", action: "liked your post",
  });
});

test("unavailable attachment uploads give a recoverable message", () => {
  const error = { response: { status: 503, data: { message: "Cloudinary is not configured." } } };
  assert.match(getChatSendError(error, true), /draft is still here/);
  assert.equal(getChatSendError({ response: { data: { message: "Try again." } } }, false), "Try again.");
});
