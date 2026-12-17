import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { getPushPublicKey } from "../services/pushNotifications.js";
import { getVisibilityRestrictions } from "../services/moderation.js";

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
