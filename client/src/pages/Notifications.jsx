import { handleTabListKeyDown } from "../utils/accessibility.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/axios.js";
import { useSocket } from "../context/SocketContext.jsx";
import Avatar from "../components/Avatar.jsx";
import VerificationBadges from "../components/VerificationBadges.jsx";
import { getActivityText } from "../utils/messageDisplay.js";
import { groupActivity } from "../utils/groupActivity.js";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "like", label: "Likes" },
  { id: "comment", label: "Comments" },
  { id: "follow", label: "Follows" },
  { id: "mention", label: "Mentions" },
  { id: "message", label: "Messages" },
  { id: "reaction", label: "Reactions" },
];

const getTimeGroup = (createdAt) => {
  const date = new Date(createdAt);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekStart = new Date(today);
  weekStart.setDate(weekStart.getDate() - 6);
  if (date >= today) return "Today";
  if (date >= yesterday) return "Yesterday";
  if (date >= weekStart) return "This Week";
  return "Earlier";
};

const getDestination = (notification) => {
  const actorUsername = notification.actor?.username;
  if (["message", "reaction"].includes(notification.type) && actorUsername) {
    return `/chat/${encodeURIComponent(actorUsername)}`;
  }
  if (notification.post?._id) return "/post/" + encodeURIComponent(notification.post._id);
  if (notification.post?.authorUsername) {
    return `/profile/${encodeURIComponent(notification.post.authorUsername)}`;
  }
  if (actorUsername) return `/profile/${encodeURIComponent(actorUsername)}`;
  return notification.url?.startsWith("#/") ? notification.url.slice(1) : "/";
};

export default function Notifications() {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const [filter, setFilter] = useState("all");
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async ({ nextPage = 1, append = false } = {}) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/notifications", {
        params: { page: nextPage, limit: 20, type: filter },
      });
      setNotifications((current) => append
        ? [...current, ...data.notifications.filter((item) =>
          !current.some((existing) => existing._id === item._id)
        )]
        : data.notifications);
      setUnreadCount(data.unreadCount);
      setPage(data.page);
      setHasMore(data.hasMore);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load notifications.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNewNotification = () => void loadNotifications();
    const handleNotificationRead = () => void loadNotifications();
    socket.on("notification:new", handleNewNotification);
    socket.on("notification:read", handleNotificationRead);
    return () => {
      socket.off("notification:new", handleNewNotification);
      socket.off("notification:read", handleNotificationRead);
    };
  }, [socket, loadNotifications]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("socialx-notifications-count", {
      detail: { unreadCount },
    }));
  }, [unreadCount]);

  const groupedNotifications = useMemo(() => {
    const groups = new Map();
    for (const notification of notifications) {
      const group = getTimeGroup(notification.createdAt);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(notification);
    }
    return [...groups.entries()].map(([label, items]) => [label, groupActivity(items)]);
  }, [notifications]);

  const markRead = async (notification) => {
    if (notification.readAt) return;
    const readAt = new Date().toISOString();
    setNotifications((current) => current.map((item) =>
      item._id === notification._id ? { ...item, readAt } : item
    ));
    setUnreadCount((count) => Math.max(0, count - 1));
    try {
      const { data } = await api.patch(`/notifications/${notification._id}/read`);
      setUnreadCount(data.unreadCount);
    } catch (requestError) {
      setNotifications((current) => current.map((item) =>
        item._id === notification._id ? { ...item, readAt: null } : item
      ));
      setUnreadCount((count) => count + 1);
      setError(requestError.response?.data?.message || "Could not mark notification as read.");
    }
  };

  const markAllRead = async () => {
    if (!unreadCount || markingAll) return;
    const previousNotifications = notifications;
    const previousCount = unreadCount;
    setMarkingAll(true);
    setNotifications((current) => current.map((item) =>
      item.readAt ? item : { ...item, readAt: new Date().toISOString() }
    ));
    setUnreadCount(0);
    setError("");
    try {
      await api.patch("/notifications/read-all");
      window.dispatchEvent(new CustomEvent("socialx-notifications-read"));
    } catch (requestError) {
      setNotifications(previousNotifications);
      setUnreadCount(previousCount);
      setError(requestError.response?.data?.message || "Could not mark notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (notification, items = [notification]) => {
    for (const item of items) await markRead(item);
    navigate(getDestination(notification));
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 sm:pb-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">Activity</h1>
          <p className="mt-1 text-sm text-subtext">
            {unreadCount ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}` : "You’re all caught up."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void markAllRead()}
          disabled={!unreadCount || markingAll}
          className="min-h-10 rounded-full border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-light disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markingAll ? "Marking..." : "Mark all read"}
        </button>
      </header>

      <div role="tablist" onKeyDown={handleTabListKeyDown} aria-label="Filter notifications" className="mb-5 flex gap-2 overflow-x-auto pb-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`notification-tab-${item.id}`} aria-controls="notification-panel" aria-selected={filter === item.id} tabIndex={filter === item.id ? 0 : -1}
            onClick={() => setFilter(item.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              filter === item.id
                ? "bg-brand-fill text-white"
                : "border border-border bg-surface text-subtext hover:text-brand"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section id="notification-panel" role="tabpanel" aria-labelledby={`notification-tab-${filter}`}>
      {error && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-surface p-4 text-sm text-accent">
          <span>{error}</span>
          <button type="button" onClick={() => void loadNotifications()} className="shrink-0 font-semibold underline">Retry</button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-label="Loading notifications">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex animate-pulse items-center gap-3 rounded-2xl border border-border bg-surface p-4">
              <div className="h-11 w-11 rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-2/3 rounded bg-muted" />
                <div className="h-3 w-1/3 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <h2 className="font-bold text-ink">No activity yet</h2>
          <p className="mt-2 text-sm text-subtext">New likes, comments, follows, mentions, messages, and reactions will show up here.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedNotifications.map(([group, items]) => (
            <section key={group} aria-labelledby={`notifications-${group.replace(/\s/g, "-")}`}>
              <h2 id={`notifications-${group.replace(/\s/g, "-")}`} className="mb-2 px-1 text-sm font-bold text-subtext">{group}</h2>
              <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                {items.map(({ items: entries, actors }) => {
                  const notification = entries[0];
                  const unread = entries.some((item) => !item.readAt);
                  const text = getActivityText(notification);
                  return (
                    <div
                      key={notification._id}
                      className={`flex items-center gap-3 border-b border-border p-4 last:border-b-0 ${
                        unread ? "bg-blue-50/70 dark:bg-blue-950/25" : ""
                      }`}
                    >
                      <Link
                        to={notification.actor?.username
                          ? `/profile/${encodeURIComponent(notification.actor.username)}`
                          : "/notifications"}
                        onClick={() => void markRead(notification)}
                        aria-label={notification.actor?.username
                          ? `View @${notification.actor.username}'s profile`
                          : "View notification"}
                      >
                        <Avatar
                          username={notification.actor?.username || "SocialX"}
                          color={notification.actor?.avatarColor}
                          profilePhoto={notification.actor?.avatar}
                          size="md"
                        />
                      </Link>
                      <div className="min-w-0 flex-1 text-left">
                        <p className="text-sm text-ink">
                          {text.username && (
                            <>
                              <Link
                                to={`/profile/${encodeURIComponent(text.username)}`}
                                onClick={() => void markRead(notification)}
                                className="font-bold hover:text-brand"
                              >
                                @{text.username}
                              </Link>{" "}
                              <VerificationBadges emailVerified={notification.actor?.emailVerified} />
                            </>
                          )}
                          {actors.length > 1 && <span>and {actors.length - 1} {actors.length === 2 ? "other" : "others"} </span>}
                          <button
                            type="button"
                            onClick={() => void openNotification(notification, entries)}
                            className="text-left hover:text-brand"
                          >
                            {text.action}
                          </button>
                        </p>
                        {notification.type !== "message" && notification.post?.text && (
                          <button
                            type="button"
                            onClick={() => void openNotification(notification, entries)}
                            className="mt-1 block w-full truncate text-left text-sm text-subtext hover:text-brand"
                          >
                            {notification.post.text}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void openNotification(notification, entries)}
                          className="mt-1 block text-left"
                        >
                          <time className="text-xs text-subtext" dateTime={notification.createdAt}>
                            {new Date(notification.createdAt).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                        </button>
                      </div>
                      {notification.type !== "message" && notification.post?.thumbnail && (
                        <img src={notification.post.thumbnail} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" />
                      )}
                      {unread && (
                        <span aria-label="Unread" className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-fill" />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {hasMore && (
            <button
              type="button"
              onClick={() => void loadNotifications({ nextPage: page + 1, append: true })}
              disabled={loadingMore}
              className="w-full rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-brand hover:bg-muted disabled:opacity-50"
            >
              {loadingMore ? "Loading..." : "Load more"}
            </button>
          )}
        </div>
      )}
      </section>
    </div>
  );
}
