import { createHmac, randomInt, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import User from "../models/User.js";
import Post from "../models/Post.js";
import mongoose from "mongoose";
import { notifyUser } from "../services/pushNotifications.js";
import { getUploadDetails } from "../middleware/upload.js";
import { deleteMediaAssets, uploadMediaBuffer } from "../services/mediaStorage.js";
import {
  filterBlockedComments,
  getVisibilityRestrictions,
  usersAreBlocked,
} from "../services/moderation.js";

const VERIFICATION_LIFETIME_MS = 10 * 60 * 1000;
const VERIFICATION_COOLDOWN_MS = 60 * 1000;
const VERIFICATION_MAX_ATTEMPTS = 5;

const hashVerificationCode = (code) =>
  createHmac("sha256", process.env.JWT_SECRET).update(code).digest("hex");

const codesMatch = (code, savedHash) => {
  const supplied = Buffer.from(hashVerificationCode(code), "hex");
  const saved = Buffer.from(savedHash, "hex");
  return supplied.length === saved.length && timingSafeEqual(supplied, saved);
};

export const getBookmarkedPosts = async (req, res) => {
  try {
    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Number.parseInt(req.query.limit, 10) || 20;
    if (page < 1 || limit < 1) {
      return res.status(400).json({ message: "Page and limit must be positive numbers." });
    }
    const pageSize = Math.min(limit, 50);
    const user = await User.findById(req.userId).select("savedPosts");
    if (!user) return res.status(404).json({ message: "User not found." });

    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const filter = {
      _id: { $in: user.savedPosts },
      author: { $nin: restrictions.blockedIds },
    };
    const [saved, total] = await Promise.all([
      Post.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate("author", "username avatarColor profilePhoto")
        .populate("taggedUsers", "username avatarColor profilePhoto")
        .populate("comments.user", "username avatarColor profilePhoto"),
      Post.countDocuments(filter),
    ]);
    const posts = filterBlockedComments(saved, restrictions.blockedIds)
      .map((post) => ({ ...post, isBookmarked: true }));

    res.json({
      posts,
      page,
      limit: pageSize,
      total,
      hasMore: page * pageSize < total,
    });
  } catch {
    res.status(500).json({ message: "Could not load saved posts." });
  }
};

const createVerificationMailer = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) return null;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
};

const createVerificationCode = () =>
  randomInt(0, 1_000_000).toString().padStart(6, "0");

const verificationExpired = (expiresAt) => !expiresAt || expiresAt <= new Date();

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const scoreSearchResult = (user, query, followingIds) => {
  const normalizedQuery = query.toLowerCase();
  const username = user.username.toLowerCase();
  const displayName = (user.displayName || "").toLowerCase();
  let score = 0;
  if (username === normalizedQuery) score = Math.max(score, 120);
  if (displayName === normalizedQuery) score = Math.max(score, 115);
  if (username.startsWith(normalizedQuery)) score = Math.max(score, 100);
  if (displayName.startsWith(normalizedQuery)) score = Math.max(score, 95);
  if (username.includes(normalizedQuery)) score = Math.max(score, 80);
  if (displayName.includes(normalizedQuery)) score = Math.max(score, 75);
  const tokens = `${username} ${displayName}`.split(/[\s_]+/);
  if (tokens.some((token) => token.startsWith(normalizedQuery))) score = Math.max(score, 90);
  const isFollowing = followingIds.has(user._id.toString());
  return { score: score + (isFollowing ? 10 : 0), isFollowing };
};

// GET /api/users/:username - a public profile page with that user's posts
export const getUserProfile = async (req, res) => {
  try {
    const usernamePattern = new RegExp(`^${escapeRegex(req.params.username)}$`, "i");
    const user = await User.findOne({ username: usernamePattern }).select(
      "username displayName emailVerified bio avatarColor profilePhoto createdAt following interests isBot botLabel"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }
    const viewerHasBlockedUser = req.userId && Boolean(
      await User.exists({ _id: req.userId, blockedUsers: user._id })
    );
    const userHasBlockedViewer = req.userId && Boolean(
      await User.exists({ _id: user._id, blockedUsers: req.userId })
    );
    if (userHasBlockedViewer) {
      return res.status(404).json({ message: "User not found." });
    }

    const foundPosts = viewerHasBlockedUser
      ? []
      : await Post.find({ author: user._id })
        .sort({ createdAt: -1 })
        .populate("author", "username avatarColor profilePhoto isBot botLabel")
        .populate("taggedUsers", "username avatarColor profilePhoto isBot botLabel")
        .populate("comments.user", "username avatarColor profilePhoto isBot botLabel");

    const [followerCount, viewer] = await Promise.all([
      User.countDocuments({ following: user._id }),
      req.userId ? User.findById(req.userId).select("following savedPosts blockedUsers mutedUsers") : null,
    ]);
    const restrictions = req.userId ? await getVisibilityRestrictions(req.userId) : { blockedIds: [] };
    const posts = filterBlockedComments(foundPosts, restrictions?.blockedIds || []);
    const savedPostIds = new Set((viewer?.savedPosts || []).map((id) => id.toString()));
    const postsWithBookmarkState = posts.map((post) => ({
      ...post,
      isBookmarked: savedPostIds.has(post._id.toString()),
    }));

    const isFollowing = Boolean(
      viewer?.following.some((id) => id.toString() === user._id.toString())
    );
    const canMessage = Boolean(viewer && !viewerHasBlockedUser);

    res.json({
      user: {
        _id: user._id,
        name: user.displayName || user.username,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.profilePhoto,
        emailVerified: Boolean(user.emailVerified),
        isBot: Boolean(user.isBot),
        botLabel: user.botLabel || "",
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: user.profilePhoto,
        ...(req.userId === user._id.toString() ? { interests: user.interests || [] } : {}),
        createdAt: user.createdAt,
        followerCount,
        followingCount: user.following.length,
        isFollowing,
        isBlocked: Boolean(viewer?.blockedUsers.some((id) => id.toString() === user._id.toString())),
        isMuted: Boolean(viewer?.mutedUsers.some((id) => id.toString() === user._id.toString())),
        canMessage,
      },
      posts: postsWithBookmarkState,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load this profile." });
  }
};

export const searchUsers = async (req, res) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";
    if (!query) return res.json({ users: [] });
    if (query.length < 2) {
      return res.status(400).json({ message: "Enter at least 2 characters to search." });
    }

    if (!req.userId) {
      const matches = await User.find({
        $or: [
          { username: { $regex: escapeRegex(query), $options: "i" } },
          { displayName: { $regex: escapeRegex(query), $options: "i" } },
        ],
      })
        .select("username displayName avatarColor profilePhoto emailVerified isBot botLabel")
        .limit(50);
      return res.json({
        users: matches
          .map((user) => ({
            _id: user._id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarColor: user.avatarColor,
            profilePhoto: user.profilePhoto,
            emailVerified: Boolean(user.emailVerified),
            isBot: Boolean(user.isBot),
            botLabel: user.botLabel || "",
            isFollowing: false,
            canMessage: false,
          }))
          .sort((a, b) => a.username.localeCompare(b.username)),
      });
    }

    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const [viewer, matches] = await Promise.all([
      User.findById(req.userId).select("following"),
      User.find({
        _id: { $nin: [req.userId, ...restrictions.blockedIds] },
        $or: [
          { username: { $regex: escapeRegex(query), $options: "i" } },
          { displayName: { $regex: escapeRegex(query), $options: "i" } },
        ],
      })
        .select("username displayName avatarColor profilePhoto emailVerified following isBot botLabel")
        .limit(50),
    ]);

    if (!viewer) return res.status(404).json({ message: "User not found." });
    const followingIds = new Set(viewer.following.map((id) => id.toString()));
    const users = matches
      .map((user) => {
        const { score, isFollowing } = scoreSearchResult(user, query, followingIds);
        return {
          _id: user._id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarColor: user.avatarColor,
          profilePhoto: user.profilePhoto,
          emailVerified: Boolean(user.emailVerified),
          isBot: Boolean(user.isBot),
          botLabel: user.botLabel || "",
          isFollowing,
          canMessage: isFollowing &&
            user.following.some((id) => id.toString() === viewer._id.toString()),
          score,
        };
      })
      .sort((a, b) => b.score - a.score || a.username.localeCompare(b.username))
      .map(({ score, ...user }) => user);

    res.json({ users });
  } catch (error) {
    res.status(500).json({ message: "Could not search for users." });
  }
};

export const followUser = async (req, res) => {
  try {
    const usernamePattern = new RegExp(`^${escapeRegex(req.params.username)}$`, "i");
    const target = await User.findOne({ username: usernamePattern }).select("_id following");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (target._id.toString() === req.userId) {
      return res.status(400).json({ message: "You cannot follow yourself." });
    }
    if (await usersAreBlocked(req.userId, target._id)) {
      return res.status(403).json({ message: "You cannot follow an account involved in a block." });
    }
    const alreadyFollowing = await User.exists({
      _id: req.userId,
      following: target._id,
    });

    const currentUser = await User.findByIdAndUpdate(
      req.userId,
      { $addToSet: { following: target._id } },
      { new: true }
    ).select("username following");
    if (!currentUser) return res.status(404).json({ message: "User not found." });

    const followerCount = await User.countDocuments({ following: target._id });
    if (!alreadyFollowing) {
      void notifyUser({
        userId: target._id,
        actorId: req.userId,
        title: "New follower",
        body: `${currentUser.username} started following you.`,
        url: `#/profile/${encodeURIComponent(currentUser.username)}`,
        tag: `follow-${req.userId}`,
        inAppType: "follow",
      }).catch((error) => console.error("Could not notify followed user:", error.message));
    }
    res.json({
      isFollowing: true,
      followerCount,
      followingCount: currentUser.following.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not follow this user." });
  }
};

export const unfollowUser = async (req, res) => {
  try {
    const usernamePattern = new RegExp(`^${escapeRegex(req.params.username)}$`, "i");
    const target = await User.findOne({ username: usernamePattern }).select("_id");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (target._id.toString() === req.userId) {
      return res.status(400).json({ message: "You cannot unfollow yourself." });
    }

    const currentUser = await User.findByIdAndUpdate(
      req.userId,
      { $pull: { following: target._id } },
      { new: true }
    ).select("following");
    if (!currentUser) return res.status(404).json({ message: "User not found." });

    const followerCount = await User.countDocuments({ following: target._id });
    res.json({
      isFollowing: false,
      followerCount,
      followingCount: currentUser.following.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not unfollow this user." });
  }
};

export const toggleBlockUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) ||
      new mongoose.Types.ObjectId(req.params.id).toString() === req.userId) {
      return res.status(400).json({ message: "Choose a valid account to block." });
    }
    const targetId = new mongoose.Types.ObjectId(req.params.id);
    if (!await User.exists({ _id: targetId })) {
      return res.status(404).json({ message: "User not found." });
    }

    let viewer = await User.findOneAndUpdate(
      { _id: req.userId, blockedUsers: { $ne: targetId } },
      { $addToSet: { blockedUsers: targetId } },
      { new: true }
    ).select("blockedUsers");
    const isBlocked = Boolean(viewer);
    if (!viewer) {
      viewer = await User.findByIdAndUpdate(
        req.userId,
        { $pull: { blockedUsers: targetId } },
        { new: true }
      ).select("blockedUsers");
    }
    if (!viewer) return res.status(404).json({ message: "User not found." });

    if (isBlocked) {
      await Promise.all([
        User.updateOne({ _id: req.userId }, { $pull: { following: targetId } }),
        User.updateOne({ _id: targetId }, { $pull: { following: req.userId } }),
      ]);
    }
    res.json({ isBlocked });
  } catch {
    res.status(500).json({ message: "Could not update this block." });
  }
};

export const toggleMuteUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) ||
      new mongoose.Types.ObjectId(req.params.id).toString() === req.userId) {
      return res.status(400).json({ message: "Choose a valid account to mute." });
    }
    const targetId = new mongoose.Types.ObjectId(req.params.id);
    if (!await User.exists({ _id: targetId })) {
      return res.status(404).json({ message: "User not found." });
    }

    let viewer = await User.findOneAndUpdate(
      { _id: req.userId, mutedUsers: { $ne: targetId } },
      { $addToSet: { mutedUsers: targetId } },
      { new: true }
    ).select("mutedUsers");
    const isMuted = Boolean(viewer);
    if (!viewer) {
      viewer = await User.findByIdAndUpdate(
        req.userId,
        { $pull: { mutedUsers: targetId } },
        { new: true }
      ).select("mutedUsers");
    }
    if (!viewer) return res.status(404).json({ message: "User not found." });
    res.json({ isMuted });
  } catch {
    res.status(500).json({ message: "Could not update this mute." });
  }
};

export const getModerationLists = async (req, res) => {
  try {
    const user = await User.findById(req.userId)
      .select("blockedUsers mutedUsers")
      .populate("blockedUsers", "username displayName avatarColor profilePhoto")
      .populate("mutedUsers", "username displayName avatarColor profilePhoto");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({
      blockedUsers: user.blockedUsers,
      mutedUsers: user.mutedUsers,
    });
  } catch {
    res.status(500).json({ message: "Could not load blocked and muted accounts." });
  }
};

// PATCH /api/users/me - update your own profile details
export const updateProfile = async (req, res) => {
  try {
    const updates = {};

    if (Object.hasOwn(req.body, "bio")) {
      if (typeof req.body.bio !== "string") {
        return res.status(400).json({ message: "Bio must be text." });
      }
      updates.bio = req.body.bio.slice(0, 160);
    }

    if (Object.hasOwn(req.body, "displayName")) {
      if (typeof req.body.displayName !== "string") {
        return res.status(400).json({ message: "Name must be text." });
      }
      updates.displayName = req.body.displayName.trim().slice(0, 50);
    }

    if (Object.hasOwn(req.body, "profilePhoto")) {
      return res.status(400).json({ message: "Upload profile photos using the profile photo endpoint." });
    }

    if (Object.hasOwn(req.body, "interests")) {
      const { interests } = req.body;
      if (
        !Array.isArray(interests) ||
        interests.length > 10 ||
        interests.some((interest) =>
          typeof interest !== "string" ||
          !interest.trim() ||
          interest.trim().length > 40
        )
      ) {
        return res.status(400).json({
          message: "Choose up to 10 topics, each 40 characters or fewer.",
        });
      }
      const uniqueInterests = new Map();
      interests.forEach((interest) => {
        const topic = interest.trim();
        const key = topic.toLowerCase();
        if (!uniqueInterests.has(key)) uniqueInterests.set(key, topic);
      });
      updates.interests = [...uniqueInterests.values()];
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No profile details were provided." });
    }

    const user = await User.findByIdAndUpdate(req.userId, updates, { new: true });

    res.json({
      user: {
        id: user._id,
        username: user.username,
        displayName: user.displayName || user.username,
        email: user.email,
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: user.profilePhoto,
        interests: user.interests || [],
        emailVerified: Boolean(user.emailVerified),
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Could not update your profile." });
  }
};

export const updateProfilePhoto = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Choose an image to upload." });
  const details = getUploadDetails(req.file);
  if (!details || details.type !== "photo") {
    return res.status(400).json({ message: "Choose a supported image smaller than 8 MB." });
  }

  let uploaded;
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found." });

    uploaded = await uploadMediaBuffer(req.file.buffer, {
      folder: "socialx/avatars",
      resourceType: details.resourceType,
    });
    const previousPhoto = user.profilePhoto;
    user.profilePhoto = { ...uploaded };
    await user.save();
    await deleteMediaAssets([previousPhoto]);

    res.json({
      user: {
        id: user._id,
        username: user.username,
        displayName: user.displayName || user.username,
        email: user.email,
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: user.profilePhoto,
        interests: user.interests || [],
        emailVerified: Boolean(user.emailVerified),
      },
    });
  } catch (error) {
    if (uploaded) await deleteMediaAssets([uploaded]);
    res.status(error.status || 500).json({
      message: error.status === 503 ? error.message : "Could not upload your profile photo.",
    });
  }
};

export const removeProfilePhoto = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found." });
    const previousPhoto = user.profilePhoto;
    user.profilePhoto = null;
    await user.save();
    await deleteMediaAssets([previousPhoto]);
    res.json({
      user: {
        id: user._id,
        username: user.username,
        displayName: user.displayName || user.username,
        email: user.email,
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: null,
        interests: user.interests || [],
        emailVerified: Boolean(user.emailVerified),
      },
    });
  } catch {
    res.status(500).json({ message: "Could not remove your profile photo." });
  }
};

export const requestEmailVerification = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found." });
    if (user.emailVerified) return res.json({ message: "Your email is already verified." });
    if (
      user.emailVerificationRequestedAt &&
      Date.now() - user.emailVerificationRequestedAt.getTime() < VERIFICATION_COOLDOWN_MS
    ) {
      return res.status(429).json({ message: "Wait one minute before requesting another email code." });
    }

    const mailer = createVerificationMailer();
    if (!mailer) {
      return res.status(503).json({ message: "Email verification is not configured. Contact support." });
    }

    const code = createVerificationCode();
    user.emailVerificationCodeHash = hashVerificationCode(code);
    user.emailVerificationExpiresAt = new Date(Date.now() + VERIFICATION_LIFETIME_MS);
    user.emailVerificationRequestedAt = new Date();
    user.emailVerificationAttempts = 0;
    await user.save();

    try {
      await mailer.sendMail({
        from: process.env.SMTP_FROM,
        to: user.email,
        subject: "Verify your SocialX email",
        text: `Your SocialX email verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      user.emailVerificationCodeHash = null;
      user.emailVerificationExpiresAt = null;
      user.emailVerificationRequestedAt = null;
      await user.save();
      console.error("Could not send SocialX email verification:", error.message);
      return res.status(502).json({ message: "Could not send the verification email. Try again later." });
    }

    res.json({ message: "A verification code has been sent to your email." });
  } catch (error) {
    res.status(500).json({ message: "Could not request email verification." });
  }
};

export const confirmEmailVerification = async (req, res) => {
  try {
    const code = typeof req.body.code === "string" ? req.body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: "Enter the six-digit code sent to your email." });
    }
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found." });
    if (user.emailVerified) return res.json({ user: { emailVerified: true } });
    if (user.emailVerificationAttempts >= VERIFICATION_MAX_ATTEMPTS) {
      return res.status(429).json({ message: "Too many incorrect codes. Request a new code." });
    }
    if (
      !user.emailVerificationCodeHash ||
      verificationExpired(user.emailVerificationExpiresAt)
    ) {
      return res.status(400).json({ message: "The code is invalid or expired. Request a new code." });
    }
    if (!codesMatch(code, user.emailVerificationCodeHash)) {
      user.emailVerificationAttempts += 1;
      if (user.emailVerificationAttempts >= VERIFICATION_MAX_ATTEMPTS) {
        user.emailVerificationCodeHash = null;
        user.emailVerificationExpiresAt = null;
      }
      await user.save();
      return res.status(400).json({ message: "The code is invalid or expired." });
    }

    user.emailVerified = true;
    user.emailVerificationCodeHash = null;
    user.emailVerificationExpiresAt = null;
    user.emailVerificationRequestedAt = null;
    user.emailVerificationAttempts = 0;
    await user.save();
    res.json({
      user: {
        emailVerified: true,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Could not verify your email." });
  }
};
