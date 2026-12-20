import test from "node:test";
import assert from "node:assert/strict";
import { beforePageCursor, decodePageCursor, encodePageCursor } from "../src/services/pageCursor.js";

test("page cursors preserve timestamp and ID for stable ordering", () => {
  const item = { createdAt: new Date("2026-12-19T12:34:56.789Z"), _id: "694537980000000000000001" };
  const cursor = decodePageCursor(encodePageCursor(item));
  assert.deepEqual(cursor, { createdAt: item.createdAt, id: item._id });
  assert.deepEqual(beforePageCursor(cursor), {
    $or: [
      { createdAt: { $lt: item.createdAt } },
      { createdAt: item.createdAt, _id: { $lt: item._id } },
    ],
  });
});

test("the first page has no cursor and malformed cursors are rejected", () => {
  assert.equal(decodePageCursor(undefined), null);
  assert.deepEqual(beforePageCursor(null), {});
  for (const value of ["", "broken", [], null, Buffer.from('["invalid","bad"]').toString("base64url")]) {
    assert.throws(() => decodePageCursor(value), /Invalid cursor/);
  }
});
