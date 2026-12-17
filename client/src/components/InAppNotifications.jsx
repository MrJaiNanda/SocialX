import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import api from "../api/axios.js";
import { useSocket } from "../context/SocketContext.jsx";

const DISMISS_AFTER_MS = 7000;

export default function InAppNotifications() {
  const navigate = useNavigate();
  const { socket, connected } = useSocket();
  const [notifications, setNotifications] = useState([]);
  const cursor = useRef(null);
  const seenIds = useRef(new Set());
  const dismissTimers = useRef(new Map());
  const pollErrorLogged = useRef(false);

  const showNotifications = (incomingNotifications) => {
    const freshNotifications = incomingNotifications.filter((notification) => {
      if (!notification?._id || seenIds.current.has(notification._id)) return false;
      seenIds.current.add(notification._id);
      return true;
    });

    if (seenIds.current.size > 200) {
      seenIds.current = new Set([...seenIds.current].slice(-100));
    }

    if (!freshNotifications.length) return;
    setNotifications((current) => [...freshNotifications.reverse(), ...current].slice(0, 4));
    freshNotifications.forEach((notification) => {
      const timer = setTimeout(() => {
        dismissTimers.current.delete(notification._id);
        setNotifications((current) => current.filter((item) => item._id !== notification._id));
      }, DISMISS_AFTER_MS);
      dismissTimers.current.set(notification._id, timer);
    });
  };

  useEffect(() => {
    let active = true;

    const poll = async () => {
      try {
        const { data } = await api.get("/notifications/in-app", {
          params: cursor.current ? { after: cursor.current } : undefined,
        });
        if (!active) return;

        const latestNotification = data.notifications.at(-1);
        const nextCursor = data.notifications.length === 20
          ? latestNotification.createdAt
          : data.serverTime;
        cursor.current = new Date(Date.parse(nextCursor) - 1000).toISOString();
        pollErrorLogged.current = false;
        showNotifications(data.notifications);
      } catch (error) {
        if (active && !pollErrorLogged.current) {
          console.error(
            "Could not check for in-app notifications:",
            error.response?.data?.message || error.message
          );
          pollErrorLogged.current = true;
        }
      }
    };

    void poll();
    const handleNotification = (notification) => showNotifications([notification]);
    socket?.on("notification:new", handleNotification);
    socket?.on("connect", poll);
    const fallbackInterval = connected ? null : window.setInterval(() => void poll(), 30_000);
    return () => {
      active = false;
      if (fallbackInterval) window.clearInterval(fallbackInterval);
      socket?.off("notification:new", handleNotification);
      socket?.off("connect", poll);
    };
  }, [socket, connected]);

  useEffect(() => () => {
      dismissTimers.current.forEach(clearTimeout);
      dismissTimers.current.clear();
  }, []);

  const dismiss = (id) => {
    clearTimeout(dismissTimers.current.get(id));
    dismissTimers.current.delete(id);
    setNotifications((current) => current.filter((item) => item._id !== id));
  };

  const openNotification = (notification) => {
    dismiss(notification._id);
    const destination = notification.url.startsWith("#/")
      ? notification.url.slice(1)
      : "/";
    navigate(destination);
  };

  if (!notifications.length) return null;

  return (
    <div
      aria-label="Recent notifications"
      aria-live="polite"
      className="fixed right-4 top-[max(env(safe-area-inset-top),1rem)] z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
    >
      {notifications.map((notification) => (
        <div
          key={notification._id}
          className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-left shadow-lg"
        >
          <button
            type="button"
            onClick={() => openNotification(notification)}
            className="min-w-0 flex-1 text-left"
          >
            <span className="block text-sm font-bold text-ink">{notification.title}</span>
            <span className="mt-1 block text-sm text-subtext">{notification.body}</span>
          </button>
          <button
            type="button"
            onClick={() => dismiss(notification._id)}
            aria-label="Dismiss notification"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-subtext hover:bg-muted hover:text-ink"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        </div>
      ))}
      <Link
        to="/notifications"
        className="self-end rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold text-brand shadow-lg hover:bg-muted"
      >
        View all notifications
      </Link>
    </div>
  );
}
