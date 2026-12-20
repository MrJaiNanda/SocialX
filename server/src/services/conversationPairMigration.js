const pairIndex = {
  name: "participantKey_1",
  unique: true,
  partialFilterExpression: { participantKey: { $type: "string" } },
};

export async function migrateConversationPairs(collection, { onlyLegacy = false } = {}) {
  let indexes;
  try {
    indexes = await collection.indexes();
  } catch (error) {
    if (error.code !== 26) throw error;
    indexes = [];
  }
  const legacy = indexes.find((index) =>
    index.name === "participants_1" && index.unique === true &&
    Object.keys(index.key || {}).length === 1 && index.key.participants === 1
  );
  if (onlyLegacy && !legacy) return { migrated: false };

  for await (const conversation of collection.find(
    { participants: { $size: 2 } },
    { projection: { _id: 1, participants: 1, participantKey: 1 } }
  )) {
    const participantKey = conversation.participants.map(String).sort().join(":");
    if (conversation.participantKey !== participantKey) {
      await collection.updateOne({ _id: conversation._id }, { $set: { participantKey } });
    }
  }

  // Keep the old index in place until the replacement has been created successfully.
  await collection.createIndex({ participantKey: 1 }, pairIndex);
  if (legacy) {
    try {
      await collection.dropIndex(legacy.name);
    } catch (error) {
      if (error.code !== 27) throw error;
    }
  }
  return { migrated: Boolean(legacy) };
}
