import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrateConversationPairs } from "../services/conversationPairMigration.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(directory, "../../.env") });

try {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI must be configured.");
  await mongoose.connect(process.env.MONGO_URI);
  await migrateConversationPairs(mongoose.connection.collection("conversations"));
  console.info("Conversation pair-key migration completed.");
} catch (error) {
  console.error("Conversation pair-key migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
