import mongoose from "mongoose";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import { notifyUser } from "../services/pushNotifications.js";
import { getUploadDetails } from "../middleware/upload.js";
import { deleteMediaAssets, uploadMediaBuffer } from "../services/mediaStorage.js";
import { cleanMedia, isValidMedia, mediaAccessibility, parseMediaPayload } from "../services/mediaPayload.js";
import { getVisibilityRestrictions, usersAreBlocked } from "../services/moderation.js";
import { emitToUser } from "../socket/index.js";
import { beforePageCursor, decodePageCursor, encodePageCursor } from "../services/pageCursor.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const usersMutuallyFollow = (viewer, target) => {
  const viewerId = viewer._id.toString();
  const targetId = target._id.toString();
  const viewerBlocksTarget = (viewer.blockedUsers || []).some((id) => id.toString() === targetId);
  const targetBlocksViewer = (target.blockedUsers || []).some((id) => id.toString() === viewerId);
  return (
    !viewerBlocksTarget &&
    !targetBlocksViewer &&
    viewer.following.some((id) => id.toString() === targetId) &&
    target.following.some((id) => id.toString() === viewerId)
  );
};

export const validateMedia = (media) => {
  if (media === null || media === undefined) return null;
  return isValidMedia(media, { allowLegacy: true }) ? media : false;
};

const getChatTarget = async (viewerId, username) => {
  const [viewer, target] = await Promise.all([
    User.findById(viewerId).select("username following blockedUsers"),
    User.findOne({ username: new RegExp(`^${escapeRegex(username)}$`, "i") }).select(
      "username displayName avatarColor profilePhoto following blockedUsers"
    ),
  ]);
  if (!viewer || !target) return { viewer, target: null, blocked: false };
  return {
    viewer,
    target,
    blocked: await usersAreBlocked(viewer._id, target._id),
  };
};

const orderedParticipantIds = (first, second) =>
  [first._id, second._id].sort((a, b) => a.toString().localeCompare(b.toString()));

const getOrCreateConversation = async (participants) => {
  const participantKey = participants.map((id) => id.toString()).sort().join(":");
  const pairQuery = { participantKey };
  let conversation = await Conversation.findOne(pairQuery);
  if (conversation) return conversation;

  const participantsQuery = { participants: { $all: participants, $size: 2 } };
  conversation = await Conversation.findOne(participantsQuery);
  if (conversation) {
    if (conversation.participantKey !== participantKey) {
      try {
        await Conversation.updateOne(
          { _id: conversation._id, participantKey: { $exists: false } },
          { $set: { participantKey } }
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        const canonical = await Conversation.findOne(pairQuery);
        if (canonical) return canonical;
        throw error;
      }
      conversation.participantKey = participantKey;
    }
    return conversation;
  }

  try {
    return await Conversation.create({ participants, participantKey });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const canonical = await Conversation.findOne(pairQuery);
    if (canonical) return canonical;
    const existing = await Conversation.findOne(participantsQuery);
    if (existing) return existing;
    throw error;
  }
};

export const getConversations = async (req, res) => {
  try {
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const conversations = await Conversation.find({ participants: req.userId })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .populate("participants", "username displayName avatarColor profilePhoto");

    const visibleConversations = conversations.filter((conversation) => {
      const peer = conversation.participants.find(
        (participant) => participant._id.toString() !== req.userId
      );
      return peer && !restrictions.blockedIds.includes(peer._id.toString());
    });
    const conversationIds = visibleConversations.map((conversation) => conversation._id);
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
      conversations: visibleConversations.map((conversation) => {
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
    let cursor;
    try {
      cursor = decodePageCursor(req.query.cursor);
    } catch {
      return res.status(400).json({ message: "Invalid chat cursor." });
    }
    const { viewer, target, blocked } = await getChatTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (viewer._id.equals(target._id)) {
      return res.status(400).json({ message: "You cannot message yourself." });
    }
    if (blocked) return res.status(403).json({ message: "Messaging is unavailable for this account." });

    const conversation = await getOrCreateConversation(orderedParticipantIds(viewer, target));

    const pageSize = 50;
    const page = await Message.find({ conversation: conversation._id, ...beforePageCursor(cursor) })
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageSize + 1)
      .populate("sender", "username displayName avatarColor profilePhoto");
    const hasMore = page.length > pageSize;
    const messages = page.slice(0, pageSize);
    const nextCursor = hasMore ? encodePageCursor(messages[messages.length - 1]) : null;
    messages.reverse();

    res.json({
      conversation: {
        _id: conversation._id,
        peer: {
          _id: target._id,
          username: target.username,
          displayName: target.displayName,
          avatarColor: target.avatarColor,
          profilePhoto: target.profilePhoto,
        },
        lastMessage: conversation.lastMessage,
        lastMessageAt: conversation.lastMessageAt,
      },
      messages,
      nextCursor,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load this chat." });
  }
};

export const reactToMessage = async (req, res) => {
  const { emoji } = req.body;
  if (!["❤️", "👍", "😂", "😮", "😢", "🔥"].includes(emoji) ||
    !mongoose.isValidObjectId(req.params.messageId)) {
    return res.status(400).json({ message: "Choose a valid reaction." });
  }
  try {
    const { viewer, target, blocked } = await getChatTarget(req.userId, req.params.username);
    if (!target || blocked) return res.status(404).json({ message: "Conversation not found." });
    const conversation = await Conversation.findOne({
      participants: { $all: [req.userId, target._id], $size: 2 },
    });
    if (!conversation) return res.status(404).json({ message: "Conversation not found." });
    const userId = new mongoose.Types.ObjectId(req.userId);
    const ownReactions = { $filter: {
      input: "$$existing", as: "r", cond: { $eq: ["$$r.user", userId] },
    } };
    const ownEmojis = { $map: { input: ownReactions, as: "r", in: "$$r.emoji" } };
    const otherReactions = { $filter: {
      input: "$$existing", as: "r", cond: { $ne: ["$$r.user", userId] },
    } };
    const updated = { $let: {
      vars: { existing: { $ifNull: ["$reactions", []] } },
      in: { $concatArrays: [
        otherReactions,
        { $cond: [{ $in: [emoji, ownEmojis] }, [], [{ user: userId, emoji }]] },
      ] },
    } };
    const before = await Message.findOneAndUpdate(
      { _id: req.params.messageId, conversation: conversation._id },
      [{ $set: { reactions: updated } }],
      { new: false }
    );
    if (!before) return res.status(404).json({ message: "Message not found." });
    const previous = before.reactions || [];
    const same = previous.some((reaction) => String(reaction.user) === req.userId && reaction.emoji === emoji);
    const reactions = previous.filter((reaction) => String(reaction.user) !== req.userId)
      .map((reaction) => ({ user: reaction.user, emoji: reaction.emoji }));
    if (!same) reactions.push({ user: userId, emoji });
    const payload = { conversationId: String(conversation._id), messageId: String(before._id), reactions };
    emitToUser(req.userId, "message:reaction", payload);
    emitToUser(target._id, "message:reaction", payload);
    if (!same && String(before.sender) !== req.userId) {
      void notifyUser({
        userId: before.sender, actorId: req.userId, title: "Message reaction",
        body: `Someone reacted ${emoji} to your message.`,
        url: `#/chat/${encodeURIComponent(viewer.username)}`,
        tag: `reaction-${before._id}-${req.userId}`, inAppType: "reaction",
      }).catch((error) => console.error("Could not notify reaction:", error.message));
    }
    res.json({ reactions });
  } catch {
    res.status(500).json({ message: "Could not update reaction." });
  }
};

export const markMessagesRead = async (req, res) => {
  const ids = req.body.messageIds;
  if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "Invalid message IDs." });
  }
  try {
    const { target, blocked } = await getChatTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (blocked) return res.status(403).json({ message: "Messaging is unavailable for this account." });
    const conversation = await Conversation.findOne({
      participants: { $all: [req.userId, target._id], $size: 2 },
    });
    if (!conversation) return res.status(404).json({ message: "Conversation not found." });
    const unread = await Message.find({
      _id: { $in: ids }, conversation: conversation._id,
      sender: { $ne: req.userId }, readBy: { $ne: req.userId },
    }).distinct("_id");
    if (unread.length) {
      await Message.updateMany({ _id: { $in: unread } }, { $addToSet: { readBy: req.userId } });
      emitToUser(target._id, "message:read", {
        conversationId: conversation._id.toString(), readerId: req.userId, messageIds: unread.map(String),
      });
    }
    res.json({ messageIds: unread.map(String) });
  } catch {
    res.status(500).json({ message: "Could not update read status." });
  }
};

export const openConversationWithUser = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    return res.status(400).json({ message: "Invalid user ID." });
  }
  if (req.params.userId === req.userId) {
    return res.status(400).json({ message: "You cannot message yourself." });
  }

  try {
    const [viewer, target] = await Promise.all([
      User.findById(req.userId).select("username"),
      User.findById(req.params.userId).select(
        "username displayName avatarColor profilePhoto emailVerified"
      ),
    ]);
    if (!viewer || !target) return res.status(404).json({ message: "User not found." });
    if (await usersAreBlocked(viewer._id, target._id)) {
      return res.status(403).json({ message: "Messaging is unavailable for this account." });
    }

    const conversation = await getOrCreateConversation(orderedParticipantIds(viewer, target));

    res.json({
      conversation: {
        _id: conversation._id,
        peer: {
          _id: target._id,
          name: target.displayName || target.username,
          username: target.username,
          displayName: target.displayName || target.username,
          avatar: target.profilePhoto,
          avatarColor: target.avatarColor,
          profilePhoto: target.profilePhoto,
          emailVerified: Boolean(target.emailVerified),
        },
      },
    });
  } catch (error) {
    console.error("Could not open conversation:", error.message);
    res.status(500).json({ message: "Could not open this conversation." });
  }
};

export const sendMessage = async (req, res) => {
  let uploadedAsset;
  let messageCreated = false;
  try {
    const text = typeof req.body.text === "string" ? req.body.text.trim().slice(0, 2000) : "";
    let media = parseMediaPayload(req.body.media);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    if (req.file) {
      const details = getUploadDetails(req.file);
      if (!details || (req.body.mediaType && req.body.mediaType !== details.type)) {
        return res.status(400).json({ message: "This attachment is not valid." });
      }
      media = {
        type: details.type,
        url: "https://upload-pending.invalid/media",
        publicId: "upload-pending",
        resourceType: details.resourceType,
        file: req.file,
        ...mediaAccessibility({ ...parseMediaPayload(req.body.mediaAccessibility), type: details.type }),
      };
    }
    media = validateMedia(media);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    if (media?.url && !media.file) {
      return res.status(400).json({ message: "Upload attachments using the file picker." });
    }
    if (media?.value?.startsWith("data:")) {
      return res.status(400).json({ message: "Please upload attachments as files instead of embedded data." });
    }
    if (!text && !media) return res.status(400).json({ message: "Enter a message or add an attachment." });

    const { viewer, target, blocked } = await getChatTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (viewer._id.equals(target._id)) {
      return res.status(400).json({ message: "You cannot message yourself." });
    }
    if (blocked) return res.status(403).json({ message: "Messaging is unavailable for this account." });

    const conversation = await getOrCreateConversation(orderedParticipantIds(viewer, target));

    let storedMedia = media;
    if (media?.file) {
      const uploaded = await uploadMediaBuffer(media.file.buffer, {
        folder: "socialx/chat",
        resourceType: media.resourceType,
      });
      storedMedia = { type: media.type, ...uploaded, ...mediaAccessibility(media) };
      uploadedAsset = storedMedia;
    }

    const message = await Message.create({
      conversation: conversation._id,
      sender: viewer._id,
      text,
      media: cleanMedia(storedMedia),
      readBy: [viewer._id],
    });
    messageCreated = true;
    const preview = text || (media?.type === "gif" ? "Sent a GIF" : media?.type === "audio" ? "Sent a voice note" : `Sent a ${media?.type || "message"}`);
    conversation.lastMessage = preview;
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();

    const populated = await Message.findById(message._id).populate(
      "sender",
      "username displayName avatarColor profilePhoto"
    );
    emitToUser(target._id, "message:new", {
      conversationId: conversation._id.toString(),
      message: populated,
    });
    void notifyUser({
      userId: target._id,
      actorId: viewer._id.toString(),
      title: `Message from ${viewer.username}`,
      body: preview.slice(0, 240),
      url: `#/chat/${encodeURIComponent(viewer.username)}`,
      tag: `chat-${conversation._id}`,
      inAppType: "message",
    }).catch((error) => console.error("Could not notify chat recipient:", error.message));

    res.status(201).json({ message: populated });
  } catch (error) {
    if (uploadedAsset && !messageCreated) await deleteMediaAssets([uploadedAsset]);
    res.status(error.status || 500).json({
      message: error.status === 503 ? error.message : "Could not send this message.",
    });
  }
};

export const deleteMessage = async (req, res) => {
  try {
    const { target, blocked } = await getChatTarget(req.userId, req.params.username);
    if (!target) return res.status(404).json({ message: "User not found." });
    if (blocked) return res.status(403).json({ message: "Messaging is unavailable for this account." });
    const conversation = await Conversation.findOne({
      participants: { $all: [req.userId, target._id], $size: 2 },
    });
    if (!conversation) return res.status(404).json({ message: "Conversation not found." });
    const message = await Message.findOne({
      _id: req.params.messageId,
      conversation: conversation._id,
      sender: req.userId,
    });
    if (!message) return res.status(404).json({ message: "Message not found." });

    const media = message.media;
    const wasLastMessage = conversation.lastMessageAt?.getTime() === message.createdAt.getTime();
    await message.deleteOne();
    await deleteMediaAssets([media]);
    if (wasLastMessage) {
      const latestMessage = await Message.findOne({ conversation: conversation._id })
        .sort({ createdAt: -1 })
        .select("text media createdAt");
      conversation.lastMessage = latestMessage?.text ||
        (latestMessage?.media?.type === "gif" ? "Sent a GIF" :
          latestMessage?.media?.type === "audio" ? "Sent a voice note" :
            latestMessage?.media ? `Sent a ${latestMessage.media.type}` : "");
      conversation.lastMessageAt = latestMessage?.createdAt || null;
      await conversation.save();
    }
    res.json({ message: "Message deleted." });
  } catch {
    res.status(500).json({ message: "Could not delete this message." });
  }
};
