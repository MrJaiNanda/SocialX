import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],
    participantKey: { type: String },
    lastMessage: { type: String, default: "", maxlength: 2000 },
    lastMessageAt: { type: Date, default: null },
  },
  { timestamps: true }
);

conversationSchema.pre("validate", function setParticipantKey(next) {
  if (this.participants?.length === 2) {
    this.participantKey = this.participants.map((id) => id.toString()).sort().join(":");
  }
  next();
});

conversationSchema.index(
  { participantKey: 1 },
  { unique: true, partialFilterExpression: { participantKey: { $type: "string" } } }
);

export default mongoose.model("Conversation", conversationSchema);
