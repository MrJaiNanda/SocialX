import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(scriptDirectory, "../../.env") });

if (!process.env.MONGO_URI) {
  throw new Error("MONGO_URI must be configured in server/.env.");
}

const connect = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const conversations = mongoose.connection.collection("conversations");

  for await (const conversation of conversations.find({
    participants: { $size: 2 },
  }, { projection: { _id: 1, participants: 1 } })) {
    const participantKey = conversation.participants
      .map((participantId) => participantId.toString())
      .sort()
      .join(":");
    await conversations.updateOne(
      { _id: conversation._id },
      { $set: { participantKey } }
    );
  }

  await conversations.createIndex(
    { participantKey: 1 },
    {
      name: "participantKey_1",
      unique: true,
      partialFilterExpression: { participantKey: { $type: "string" } },
    }
  );

  const indexes = await conversations.indexes();
  if (indexes.some((index) => index.name === "participants_1")) {
    await conversations.dropIndex("participants_1");
  }
};

connect()
  .then(() => console.info("Conversation pair-key migration completed."))
  .catch((error) => {
    console.error("Conversation pair-key migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
