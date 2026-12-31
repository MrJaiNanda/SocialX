<<<<<<< HEAD
import mongoose from "mongoose";

const botStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  date: { type: String, required: true },
  contentCursor: { type: Number, min: 0, default: 0 },
  scheduledSlots: { type: [String], default: [] },
  postedSlots: { type: [String], default: [] },
  postIds: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now },
}, { strict: true });

export const BotState = mongoose.models.BotState || mongoose.model("BotState", botStateSchema);

const botPostHistorySchema = new mongoose.Schema({
  key: { type: String, required: true },
  hash: { type: String, required: true },
  text: { type: String, required: true, maxlength: 500 },
  postId: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
}, { strict: true });

botPostHistorySchema.index({ key: 1, hash: 1 }, { unique: true });
botPostHistorySchema.index({ key: 1, createdAt: -1 });

export const BotPostHistory =
  mongoose.models.BotPostHistory || mongoose.model("BotPostHistory", botPostHistorySchema);

export function createMongoBotStateStore({
  stateModel = BotState,
  historyModel = BotPostHistory,
  key = "daily-posts",
} = {}) {
  return {
    async load() {
      return stateModel.findOne({ key }).lean();
    },
    async saveState(state) {
      await stateModel.findOneAndUpdate(
        { key: state.key || key },
        {
          $set: {
            date: state.date,
            contentCursor: state.contentCursor,
            scheduledSlots: state.scheduledSlots,
            postedSlots: state.postedSlots,
            postIds: state.postIds,
            updatedAt: new Date(),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    },
    async hasPublishedHash(hash) {
      return Boolean(await historyModel.exists({ key, hash }));
    },
    async getRecentPosts(limit) {
      const records = await historyModel.find({ key })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .select("text")
        .lean();
      return records.map(({ text }) => text);
    },
    async recordPublishedPost({ hash, text, postId }) {
      await historyModel.create({ key, hash, text, postId });
    },
  };
}
=======
import mongoose from "mongoose";

const botStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  date: { type: String, required: true },
  contentCursor: { type: Number, min: 0, default: 0 },
  scheduledSlots: { type: [String], default: [] },
  postedSlots: { type: [String], default: [] },
  postIds: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now },
}, { strict: true });

export const BotState = mongoose.models.BotState || mongoose.model("BotState", botStateSchema);

const botPostHistorySchema = new mongoose.Schema({
  key: { type: String, required: true },
  hash: { type: String, required: true },
  text: { type: String, required: true, maxlength: 500 },
  postId: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
}, { strict: true });

botPostHistorySchema.index({ key: 1, hash: 1 }, { unique: true });
botPostHistorySchema.index({ key: 1, createdAt: -1 });

export const BotPostHistory =
  mongoose.models.BotPostHistory || mongoose.model("BotPostHistory", botPostHistorySchema);

export function createMongoBotStateStore({
  stateModel = BotState,
  historyModel = BotPostHistory,
  key = "daily-posts",
} = {}) {
  return {
    async load() {
      return stateModel.findOne({ key }).lean();
    },
    async saveState(state) {
      await stateModel.findOneAndUpdate(
        { key: state.key || key },
        {
          $set: {
            date: state.date,
            contentCursor: state.contentCursor,
            scheduledSlots: state.scheduledSlots,
            postedSlots: state.postedSlots,
            postIds: state.postIds,
            updatedAt: new Date(),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    },
    async hasPublishedHash(hash) {
      return Boolean(await historyModel.exists({ key, hash }));
    },
    async getRecentPosts(limit) {
      const records = await historyModel.find({ key })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .select("text")
        .lean();
      return records.map(({ text }) => text);
    },
    async recordPublishedPost({ hash, text, postId }) {
      await historyModel.create({ key, hash, text, postId });
    },
  };
}

>>>>>>> 94b47098294eb4dfb99ea99beb7cce459b02a5fe
