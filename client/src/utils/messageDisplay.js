export const formatMessageDate = (value, locale) =>
  new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

export const getChatSendError = (error, hasAttachment) => {
  if (hasAttachment && error.response?.status === 503) {
    return "Attachment uploads are temporarily unavailable. Your draft is still here. Try again later or remove the attachment to send text.";
  }
  return error.response?.data?.message || error.userMessage || "Could not send the message.";
};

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
