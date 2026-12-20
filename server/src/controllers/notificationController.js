import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { getPushPublicKey } from "../services/pushNotifications.js";
import { getVisibilityRestrictions } from "../services/moderation.js";
import mongoose from "mongoose";
import { emitToUser } from "../socket/index.js";

const ACTIVITY_TYPES = new Set(["all", "like", "comment", "follow", "mention", "message", "reaction"]);

export const getNotifications = async (req, res) => {
  const page = Number.parseInt(req.query.page, 10) || 1;
  const limit = Number.parseInt(req.query.limit, 10) || 20;
  const type = typeof req.query.type === "string" ? req.query.type : "all";
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return res.status(400).json({ message: "Invalid notifications page or limit." });
  }
  if (!ACTIVITY_TYPES.has(type)) {
    return res.status(400).json({ message: "Choose a valid notification type." });
  }

  try {
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const query = {
      recipient: req.userId,
      $or: [
        { actor: null },
        { actor: { $nin: restrictions.blockedIds } },
      ],
    };
    if (type === "comment") query.type = { $in: ["comment", "reply"] };
    else if (type !== "all") query.type = type;

    const [notifications, unreadCount, total] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("actor post title body url tag type readAt createdAt")
        .populate("actor", "username displayName profilePhoto avatarColor emailVerified")
        .populate({
          path: "post",
          select: "text media.url author",
          populate: { path: "author", select: "username displayName" },
        }),
      Notification.countDocuments({
        recipient: req.userId,
        readAt: null,
        $or: [
          { actor: null },
          { actor: { $nin: restrictions.blockedIds } },
        ],
      }),
      Notification.countDocuments(query),
    ]);

    res.set("Cache-Control", "no-store");
    res.json({
      notifications: notifications.map((notification) => ({
        ...notification.toObject(),
        actor: notification.actor
          ? {
            _id: notification.actor._id,
            name: notification.actor.displayName || notification.actor.username,
            username: notification.actor.username,
            avatar: notification.actor.profilePhoto,
            avatarColor: notification.actor.avatarColor,
            emailVerified: Boolean(notification.actor.emailVerified),
          }
          : null,
        post: notification.post
          ? {
            _id: notification.post._id,
            text: (notification.post.text || "").slice(0, 180),
            thumbnail: notification.post.media?.url || "",
            authorUsername: notification.post.author?.username || "",
          }
          : null,
      })),
      unreadCount,
      page,
      limit,
      hasMore: page * limit < total,
    });
  } catch (error) {
    console.error("Could not load notifications:", error.message);
    res.status(500).json({ message: "Could not load notifications." });
  }
};

export const markNotificationRead = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.notificationId)) {
    return res.status(400).json({ message: "Invalid notification ID." });
  }
  try {
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, recipient: req.userId, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    ).select("_id readAt");
    if (!notification) {
      const ownedNotification = await Notification.exists({
        _id: req.params.notificationId,
        recipient: req.userId,
      });
      if (!ownedNotification) return res.status(404).json({ message: "Notification not found." });
    }
    const unreadCount = await Notification.countDocuments({
      recipient: req.userId,
      readAt: null,
      $or: [
        { actor: null },
        { actor: { $nin: restrictions.blockedIds } },
      ],
    });
    emitToUser(req.userId, "notification:read", {
      notificationId: req.params.notificationId,
      unreadCount,
    });
    res.json({ notification: notification || null, unreadCount });
  } catch (error) {
    res.status(500).json({ message: "Could not mark notification as read." });
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.userId, readAt: null },
      { $set: { readAt: new Date() } }
    );
    emitToUser(req.userId, "notification:read", { unreadCount: 0 });
    res.json({ unreadCount: 0 });
  } catch (error) {
    res.status(500).json({ message: "Could not mark notifications as read." });
  }
};

const PUSH_ENDPOINT_HOSTS = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
]);
const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

export const getRecentInAppNotifications = async (req, res) => {
  const after = req.query.after
    ? new Date(req.query.after)
    : new Date(Date.now() - 15_000);
  if (Number.isNaN(after.getTime())) {
    return res.status(400).json({ message: "Invalid notification cursor." });
  }

  try {
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    res.set("Cache-Control", "no-store");
    const notifications = await Notification.find({
      recipient: req.userId,
      createdAt: { $gt: after },
      $or: [
        { actor: null },
        { actor: { $nin: restrictions.blockedIds } },
      ],
    })
      .sort({ createdAt: 1, _id: 1 })
      .limit(20)
      .select("title body url tag type createdAt");

    res.json({ notifications, serverTime: new Date().toISOString() });
  } catch (error) {
    res.status(500).json({ message: "Could not load recent notifications." });
  }
};

const validateSubscription = (subscription) => {
  if (!subscription || typeof subscription !== "object" || Array.isArray(subscription)) {
    return false;
  }
  try {
    const endpoint = new URL(subscription.endpoint);
    return (
      endpoint.protocol === "https:" &&
      !endpoint.port &&
      PUSH_ENDPOINT_HOSTS.has(endpoint.hostname) &&
      typeof subscription.keys?.p256dh === "string" &&
      subscription.keys.p256dh.length <= 256 &&
      typeof subscription.keys?.auth === "string" &&
      subscription.keys.auth.length <= 128
    );
  } catch {
    return false;
  }
};

export const getPushConfiguration = (req, res) => {
  const publicKey = getPushPublicKey();
  if (!publicKey) {
    return res.status(503).json({ message: "Push notifications are not configured yet." });
  }
  res.json({ publicKey });
};

export const savePushSubscription = async (req, res) => {
  if (!validateSubscription(req.body)) {
    return res.status(400).json({ message: "Invalid push subscription." });
  }

  try {
    const user = await User.findById(req.userId).select("pushSubscriptions");
    if (!user) return res.status(404).json({ message: "User not found." });

    const subscription = {
      endpoint: req.body.endpoint,
      keys: {
        p256dh: req.body.keys.p256dh,
        auth: req.body.keys.auth,
      },
    };
    const existing = user.pushSubscriptions.find(
      (saved) => saved.endpoint === subscription.endpoint
    );
    if (existing) existing.set(subscription);
    else {
      if (user.pushSubscriptions.length >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
        return res.status(409).json({
          message: "This account already has notifications enabled on 10 devices.",
        });
      }
      user.pushSubscriptions.push(subscription);
    }
    await user.save();

    res.status(201).json({ message: "Push notifications enabled." });
  } catch (error) {
    res.status(500).json({ message: "Could not enable push notifications." });
  }
};

export const removePushSubscription = async (req, res) => {
  if (!validateSubscription(req.body)) {
    return res.status(400).json({ message: "Invalid push subscription." });
  }

  try {
    await User.updateOne(
      { _id: req.userId },
      { $pull: { pushSubscriptions: { endpoint: req.body.endpoint } } }
    );
    res.json({ message: "Push notifications disabled." });
  } catch (error) {
    res.status(500).json({ message: "Could not disable push notifications." });
  }
};
