import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    title: { type: String, required: true, maxlength: 80 },
    body: { type: String, required: true, maxlength: 240 },
    url: { type: String, required: true, maxlength: 300 },
    tag: { type: String, required: true, maxlength: 160 },
    type: { type: String, enum: ["follow", "reply", "message", "mention"], required: true },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
  },
  { versionKey: false }
);

notificationSchema.index({ recipient: 1, createdAt: 1 });

export default mongoose.model("Notification", notificationSchema);
