import { sendNotification, setVapidDetails } from "web-push";
import User from "../models/User.js";
import Notification from "../models/Notification.js";

const isConfigured = () =>
  Boolean(
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT
  );

const configureWebPush = () => {
  if (!isConfigured()) return false;
  setVapidDetails(
    process.env.VAPID_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  return true;
};

export const getPushPublicKey = () =>
  isConfigured() ? process.env.VAPID_PUBLIC_KEY : null;

export const sendPushToUsers = async (userIds, notification) => {
  if (!userIds.length || !configureWebPush()) return;

  const users = await User.find({
    _id: { $in: userIds },
    "pushSubscriptions.0": { $exists: true },
  }).select("_id pushSubscriptions");

  const deliveries = users.flatMap((user) =>
    user.pushSubscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          subscription.toObject ? subscription.toObject() : subscription,
          JSON.stringify(notification),
          { TTL: 60 }
        );
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await User.updateOne(
            { _id: user._id },
            { $pull: { pushSubscriptions: { endpoint: subscription.endpoint } } }
          );
          return;
        }
        console.error("Could not send push notification:", error.message);
      }
    })
  );

  await Promise.all(deliveries);
};

export const notifyFollowersOfPost = async ({ authorId, authorName, postId }) => {
  if (!configureWebPush()) return;
  const followers = await User.find({ following: authorId }).select("_id");
  await sendPushToUsers(
    followers.map((follower) => follower._id),
    {
      title: "New post",
      body: `${authorName} shared a new post.`,
      url: "#/",
      tag: `post-${postId}`,
    }
  );
};

export const notifyUser = async ({ userId, title, body, url, tag, inAppType }) => {
  if (!userId) return;
  if (inAppType) {
    await Notification.create({
      recipient: userId,
      title,
      body,
      url,
      tag,
      type: inAppType,
    });
  }
  if (!configureWebPush()) return;
  await sendPushToUsers([userId], { title, body, url, tag });
};
