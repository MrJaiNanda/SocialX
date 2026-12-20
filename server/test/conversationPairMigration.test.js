import test from "node:test";
import assert from "node:assert/strict";
import { migrateConversationPairs } from "../src/services/conversationPairMigration.js";

const legacy = { name: "participants_1", key: { participants: 1 }, unique: true };

function collection({ indexes = [legacy], failCreate = false } = {}) {
  const calls = [];
  return {
    calls,
    async indexes() { return indexes; },
    async *find() {
      yield { _id: "one", participants: ["b", "a"] };
      yield { _id: "two", participants: ["c", "a"], participantKey: "a:c" };
    },
    async updateOne(filter, update) { calls.push(["update", filter, update]); },
    async createIndex(key, options) {
      calls.push(["create", key, options]);
      if (failCreate) throw new Error("Index creation failed");
    },
    async dropIndex(name) { calls.push(["drop", name]); },
  };
}

test("legacy migration backfills pairs and creates the replacement before dropping the old index", async () => {
  const db = collection();
  assert.deepEqual(await migrateConversationPairs(db, { onlyLegacy: true }), { migrated: true });
  assert.deepEqual(db.calls.map(([operation]) => operation), ["update", "create", "drop"]);
  assert.deepEqual(db.calls[0][2], { $set: { participantKey: "a:b" } });
  assert.equal(db.calls[1][2].unique, true);
  assert.deepEqual(db.calls[2], ["drop", "participants_1"]);
});

test("a failed replacement never drops the existing index", async () => {
  const db = collection({ failCreate: true });
  await assert.rejects(migrateConversationPairs(db), /Index creation failed/);
  assert.equal(db.calls.some(([operation]) => operation === "drop"), false);
});

test("startup leaves unrelated indexes alone and skips completed migrations", async () => {
  const db = collection({ indexes: [{ ...legacy, unique: false }, { name: "participantKey_1" }] });
  assert.deepEqual(await migrateConversationPairs(db, { onlyLegacy: true }), { migrated: false });
  assert.deepEqual(db.calls, []);
});
