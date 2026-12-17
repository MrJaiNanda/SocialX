import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["gif", "sticker", "photo", "audio", "video"], required: true },
    value: { type: String, maxlength: 4200000 },
    url: { type: String, maxlength: 4096 },
    publicId: { type: String, maxlength: 512 },
    resourceType: { type: String, enum: ["image", "video", "raw"] },
  },
  { _id: false }
);

const commentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, default: "", maxlength: 280 },
    media: { type: mediaSchema, default: null },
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
  },
  { timestamps: true }
);

export default mongoose.model("Post", postSchema);
