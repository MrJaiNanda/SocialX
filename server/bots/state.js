import mongoose from "mongoose";

const botStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  date: { type: String, required: true },
  postedSlots: { type: [String], default: [] },
  postIds: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now },
}, { strict: true });

export const BotState = mongoose.models.BotState || mongoose.model("BotState", botStateSchema);
