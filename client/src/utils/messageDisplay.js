export const formatMessageDate = (value, locale) =>
  new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

export const getActivityText = (notification) => {
  const username = notification.actor?.username;
  if (notification.type === "message") {
    return { username, action: "sent you a message" };
  }
  const action = {
    like: "liked your post",
    comment: "commented on your post",
    reply: "commented on your post",
    follow: "followed you",
    mention: "mentioned you",
    reaction: "reacted to your message",
  }[notification.type];
  if (username && action) return { username, action };
  return { username: "", action: notification.body || notification.title };
};
