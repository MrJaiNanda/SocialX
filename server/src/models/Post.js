import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["gif", "sticker", "photo", "audio", "video"], required: true },
    value: { type: String, maxlength: 4200000 },
    url: { type: String, maxlength: 4096 },
    publicId: { type: String, maxlength: 512 },
    resourceType: { type: String, enum: ["image", "video", "raw"] },
    description: { type: String, maxlength: 300 },
    transcript: { type: String, maxlength: 4000 },
    captionsVtt: { type: String, maxlength: 16000 },
    captionLanguage: { type: String, maxlength: 35 },
  },
  { _id: false }
);

const commentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    parentId: { type: mongoose.Schema.Types.ObjectId, default: null },
    text: { type: String, default: "", maxlength: 280 },
    media: { type: mediaSchema, default: null },
    isEdited: { type: Boolean, default: false },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, default: "", maxlength: 500 },
    media: { type: mediaSchema, default: null },
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    comments: [commentSchema],
    hashtags: {
      type: [{ type: String, lowercase: true, trim: true, maxlength: 50 }],
      default: [],
    },
    mentions: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    taggedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    isEdited: { type: Boolean, default: false },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

postSchema.index({ hashtags: 1 });
postSchema.index({ createdAt: -1, _id: -1 });

export default mongoose.model("Post", postSchema);
