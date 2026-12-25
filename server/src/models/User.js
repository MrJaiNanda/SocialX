import mongoose from "mongoose";

const pushSubscriptionSchema = new mongoose.Schema(
  {
    endpoint: { type: String, required: true, maxlength: 2048 },
    keys: {
      p256dh: { type: String, required: true, maxlength: 256 },
      auth: { type: String, required: true, maxlength: 128 },
    },
  },
  { _id: false }
);

const bookmarkCollectionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  nameKey: { type: String, required: true, select: false },
  postIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
}, { timestamps: true });

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 20,
    },
    displayName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 50,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    isBot: {
      type: Boolean,
      default: false,
      index: true,
    },
    botLabel: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationCodeHash: { type: String, default: null },
    emailVerificationExpiresAt: { type: Date, default: null },
    emailVerificationRequestedAt: { type: Date, default: null },
    emailVerificationAttempts: { type: Number, default: 0 },
    password: {
      type: String,
      required: true, // stored as a bcrypt hash
    },
    bio: {
      type: String,
      default: "",
      maxlength: 160,
    },
    avatarColor: {
      // Every user gets a random accent color for their avatar initial.
      type: String,
      default: "#2D5BFF",
    },
    profilePhoto: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    following: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    savedPosts: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
      default: [],
    },
    bookmarkCollections: { type: [bookmarkCollectionSchema], default: [], select: false },
    blockedUsers: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
      index: true,
    },
    mutedUsers: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    interests: {
      type: [{ type: String, trim: true, maxlength: 40 }],
      default: [],
    },
    pushSubscriptions: {
      type: [pushSubscriptionSchema],
      default: [],
    },
    passwordResetOtpHash: {
      type: String,
      default: null,
    },
    passwordResetExpiresAt: {
      type: Date,
      default: null,
    },
    passwordResetRequestedAt: {
      type: Date,
      default: null,
    },
    passwordResetAttempts: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
