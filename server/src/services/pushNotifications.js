import { sendNotification, setVapidDetails } from "web-push";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { emitToUser } from "../socket/index.js";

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
  const [author, followers] = await Promise.all([
    User.findById(authorId).select("blockedUsers"),
    User.find({
      following: authorId,
      blockedUsers: { $ne: authorId },
      mutedUsers: { $ne: authorId },
    }).select("_id"),
  ]);
  if (!author) return;
  const blockedByAuthor = new Set(author.blockedUsers.map((id) => id.toString()));
  const recipientIds = followers
    .filter((follower) => !blockedByAuthor.has(follower._id.toString()))
    .map((follower) => follower._id);
  await sendPushToUsers(
    recipientIds,
    {
      title: "New post",
      body: `${authorName} shared a new post.`,
      url: "#/",
      tag: `post-${postId}`,
    }
  );
};

export const notifyUser = async ({
  userId,
  actorId,
  postId,
  title,
  body,
  url,
  tag,
  inAppType,
}) => {
  if (!userId) return;
  if (actorId) {
    const [recipient, actor] = await Promise.all([
      User.findById(userId).select("blockedUsers mutedUsers"),
      User.findById(actorId).select("blockedUsers"),
    ]);
    if (!recipient || !actor) return;
    const recipientId = recipient._id.toString();
    const actorUserId = actor._id.toString();
    const blockedByRecipient = recipient.blockedUsers.some(
      (id) => id.toString() === actorUserId
    );
    const blockedByActor = actor.blockedUsers.some(
      (id) => id.toString() === recipientId
    );
    const mutedByRecipient = recipient.mutedUsers.some(
      (id) => id.toString() === actorUserId
    );
    if (blockedByRecipient || blockedByActor || mutedByRecipient) return;
  }
  if (inAppType) {
    const notification = await Notification.create({
      recipient: userId,
      actor: actorId || null,
      post: postId || null,
      title,
      body,
      url,
      tag,
      type: inAppType,
    });
    emitToUser(userId, "notification:new", {
      _id: notification._id,
      title: notification.title,
      body: notification.body,
      url: notification.url,
      tag: notification.tag,
      type: notification.type,
      post: notification.post,
      createdAt: notification.createdAt,
    });
  }
  if (!configureWebPush()) return;
  await sendPushToUsers([userId], { title, body, url, tag });
};
