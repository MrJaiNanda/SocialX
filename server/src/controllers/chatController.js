import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import { notifyUser } from "../services/pushNotifications.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const usersMutuallyFollow = (viewer, target) => {
  const viewerId = viewer._id.toString();
  const targetId = target._id.toString();
  return (
    viewer.following.some((id) => id.toString() === targetId) &&
    target.following.some((id) => id.toString() === viewerId)
  );
};

export const validateMedia = (media) => {
  if (media === null || media === undefined) return null;
  if (typeof media !== "object" || Array.isArray(media)) return false;
  if (!["gif", "sticker", "photo", "audio", "video"].includes(media.type)) return false;
  if (typeof media.value !== "string" || !media.value || media.value.length > 4200000) return false;

  if (media.type === "gif") {
    try {
      const url = new URL(media.value);
      if (url.protocol !== "https:") return false;
    } catch {
      return false;
    }
  }
  if (media.type === "sticker" && media.value.length > 16) return false;
  if (media.type === "photo" && !/^data:image\/(?:jpeg|png|webp);base64,/i.test(media.value)) return false;
  if (media.type === "audio" && !/^data:audio\/(?:webm|ogg|mp4|mpeg);base64,/i.test(media.value)) return false;
  if (media.type === "video" && !/^data:video\/(?:mp4|webm|quicktime);base64,/i.test(media.value)) return false;
  return media;
};

const getMutualTarget = async (viewerId, username) => {
  const [viewer, target] = await Promise.all([
    User.findById(viewerId).select("username following"),
    User.findOne({ username: new RegExp(`^${escapeRegex(username)}$`, "i") }).select(
      "username displayName avatarColor profilePhoto following"
    ),
  ]);
  if (!viewer || !target) return { viewer, target: null, mutual: false };
  return { viewer, target, mutual: usersMutuallyFollow(viewer, target) };
};

const orderedParticipantIds = (first, second) =>
  [first._id, second._id].sort((a, b) => a.toString().localeCompare(b.toString()));

export const getConversations = async (req, res) => {
  try {
    const conversations = await Conversation.find({ participants: req.userId })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .populate("participants", "username displayName avatarColor profilePhoto");

    const conversationIds = conversations.map((conversation) => conversation._id);
    const unreadCounts = await Message.aggregate([
      {
        $match: {
          conversation: { $in: conversationIds },
          sender: { $ne: req.userId },
          readBy: { $nin: [req.userId] },
        },
      },
      { $group: { _id: "$conversation", count: { $sum: 1 } } },
    ]);
    const unreadMap = new Map(unreadCounts.map((item) => [item._id.toString(), item.count]));

    res.json({
      conversations: conversations.map((conversation) => {
        const peer = conversation.participants.find(
          (participant) => participant._id.toString() !== req.userId
        );
        return {
          _id: conversation._id,
          peer,
          lastMessage: conversation.lastMessage,
          lastMessageAt: conversation.lastMessageAt,
          unreadCount: unreadMap.get(conversation._id.toString()) || 0,
        };
      }),
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load conversations." });
  }
};

export const getConversation = async (req, res) => {
  try {
    const { viewer, target, mutual } = await getMutualTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (!mutual) return res.status(403).json({ message: "You can chat only when both users follow each other." });

    let conversation = await Conversation.findOne({
      participants: { $all: [viewer._id, target._id], $size: 2 },
    });
    if (!conversation) {
      conversation = await Conversation.create({
        participants: orderedParticipantIds(viewer, target),
      });
    }

    await Message.updateMany(
      { conversation: conversation._id, sender: { $ne: req.userId }, readBy: { $ne: req.userId } },
      { $addToSet: { readBy: req.userId } }
    );

    const messages = await Message.find({ conversation: conversation._id })
      .sort({ createdAt: 1 })
      .limit(200)
      .populate("sender", "username displayName avatarColor profilePhoto");

    res.json({
      conversation: {
        _id: conversation._id,
        peer: target,
        lastMessage: conversation.lastMessage,
        lastMessageAt: conversation.lastMessageAt,
      },
      messages,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load this chat." });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const text = typeof req.body.text === "string" ? req.body.text.trim().slice(0, 2000) : "";
    const media = validateMedia(req.body.media);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    if (!text && !media) return res.status(400).json({ message: "Enter a message or add an attachment." });

    const { viewer, target, mutual } = await getMutualTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (!mutual) return res.status(403).json({ message: "You can chat only when both users follow each other." });

    let conversation = await Conversation.findOne({
      participants: { $all: [viewer._id, target._id], $size: 2 },
    });
    if (!conversation) {
      conversation = await Conversation.create({
        participants: orderedParticipantIds(viewer, target),
      });
    }

    const message = await Message.create({
      conversation: conversation._id,
      sender: viewer._id,
      text,
      media,
      readBy: [viewer._id],
    });
    const preview = text || (media?.type === "gif" ? "Sent a GIF" : media?.type === "audio" ? "Sent a voice note" : `Sent a ${media?.type || "message"}`);
    conversation.lastMessage = preview;
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();

    const populated = await Message.findById(message._id).populate(
      "sender",
      "username displayName avatarColor profilePhoto"
    );
    void notifyUser({
      userId: target._id,
      title: `Message from ${viewer.username}`,
      body: preview.slice(0, 240),
      url: `#/chat/${encodeURIComponent(viewer.username)}`,
      tag: `chat-${conversation._id}`,
      inAppType: "message",
    }).catch((error) => console.error("Could not notify chat recipient:", error.message));

    res.status(201).json({ message: populated });
  } catch (error) {
    res.status(500).json({ message: "Could not send this message." });
  }
};
