import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import api from "../api/axios.js";
import { useSocket } from "../context/SocketContext.jsx";
import Avatar from "./Avatar.jsx";
import { shouldOpenMessagesSidebar } from "../utils/messagesNavigation.js";

export default function Navbar({ onOpenDesktopMessages }) {
  const { user, logout } = useAuth();
  const { socket, connected } = useSocket();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const mobileNavLinkClass = ({ isActive }) =>
    `flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium transition-colors ${
      isActive ? "text-brand" : "text-subtext hover:text-brand"
    }`;

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const refreshUnreadCount = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications", {
        params: { page: 1, limit: 1, type: "all" },
      });
      setUnreadCount(data.unreadCount);
    } catch (error) {
      console.error(
        "Could not load notification badge count:",
        error.response?.data?.message || error.message
      );
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return undefined;
    }
    void refreshUnreadCount();
    const handleNotification = () => void refreshUnreadCount();
    const handleNotificationRead = () => void refreshUnreadCount();
    const handleReadAll = () => void refreshUnreadCount();
    const handleCountChange = (event) => {
      if (Number.isInteger(event.detail?.unreadCount)) {
        setUnreadCount(event.detail.unreadCount);
      }
    };
    socket?.on("notification:new", handleNotification);
    socket?.on("notification:read", handleNotificationRead);
    window.addEventListener("socialx-notifications-read", handleReadAll);
    window.addEventListener("socialx-notifications-count", handleCountChange);
    if (location.pathname === "/notifications") void refreshUnreadCount();
    const fallbackInterval = connected
      ? null
      : window.setInterval(() => void refreshUnreadCount(), 30_000);
    return () => {
      if (fallbackInterval) window.clearInterval(fallbackInterval);
      socket?.off("notification:new", handleNotification);
      socket?.off("notification:read", handleNotificationRead);
      window.removeEventListener("socialx-notifications-read", handleReadAll);
      window.removeEventListener("socialx-notifications-count", handleCountChange);
    };
  }, [user, socket, connected, location.pathname, refreshUnreadCount]);

  const unreadBadge = unreadCount > 99 ? "99+" : unreadCount;

  return (
    <>
      <header className="app-header sticky top-0 z-10 bg-surface border-b border-border">
        <div className="max-w-2xl mx-auto px-2 sm:px-4 min-h-[3.5rem] flex items-center justify-between gap-2">
          <Link to="/" className="text-xl font-extrabold text-brand tracking-tight">
            SocialX
          </Link>

          <div className="flex min-w-0 items-center gap-1 sm:gap-4">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-pressed={theme === "dark"}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-subtext hover:bg-muted hover:text-brand"
          >
            {theme === "dark" ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
              </svg>
            )}
          </button>
          {user ? (
            <>
              <Link
                to="/search"
                aria-label="Search people"
                title="Search people"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-subtext hover:bg-muted hover:text-brand"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4-4" />
                </svg>
              </Link>
              <Link
                to="/notifications"
                aria-label={`Notifications${unreadCount ? `, ${unreadBadge} unread` : ""}`}
                title="Notifications"
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted hover:text-brand ${
                  location.pathname === "/notifications" ? "text-brand" : "text-subtext"
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-accent-fill px-1 text-xs font-bold text-white">
                    {unreadBadge}
                  </span>
                )}
              </Link>
              <Link
                to="/chat"
                onClick={(event) => {
                  if (shouldOpenMessagesSidebar(window.matchMedia("(min-width: 1280px)").matches, event)) {
                    event.preventDefault();
                    onOpenDesktopMessages();
                  }
                }}
                aria-label="Messages"
                title="Messages"
                className="hidden h-10 w-10 items-center justify-center rounded-full text-subtext hover:bg-muted hover:text-brand sm:inline-flex"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                  <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
                </svg>
              </Link>
              <Link
                to="/settings"
                aria-label="Settings"
                title="Settings"
                className="hidden min-h-10 items-center justify-center rounded-full px-2 text-sm font-medium text-subtext hover:bg-muted hover:text-brand sm:inline-flex sm:px-3"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 sm:mr-2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
                </svg>
                <span className="hidden sm:inline">Settings</span>
              </Link>
              <Link
                to={`/profile/${user.username}`}
                className="hidden min-w-0 items-center gap-2 text-sm font-medium text-ink hover:text-brand sm:flex"
              >
                <Avatar username={user.username} color={user.avatarColor} profilePhoto={user.profilePhoto} size="sm" />
                <span className="hidden truncate md:inline">{user.username}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="text-sm font-medium text-subtext hover:text-accent transition-colors"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="text-sm font-medium text-ink hover:text-brand">
                Log in
              </Link>
              <Link
                to="/register"
                className="text-sm font-semibold bg-brand-fill text-white px-4 py-1.5 rounded-full hover:bg-brand-dark transition-colors"
              >
                Sign up
              </Link>
            </>
          )}
          </div>
        </div>
      </header>
      {user && (
        <nav
          aria-label="Mobile navigation"
          className="mobile-navigation fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface/95 px-1 sm:px-3 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-1 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur sm:hidden"
        >
          <div className="mx-auto flex max-w-md items-center justify-around">
            <NavLink to="/" end className={mobileNavLinkClass} aria-label="Home">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
              </svg>
              <span>Home</span>
            </NavLink>
            <NavLink to={`/profile/${encodeURIComponent(user.username)}`} className={mobileNavLinkClass} aria-label="Profile">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                <circle cx="12" cy="8" r="4" />
                <path d="M5 21a7 7 0 0 1 14 0" />
              </svg>
              <span>Profile</span>
            </NavLink>
            <NavLink
              to="/notifications"
              className={mobileNavLinkClass}
              aria-label={`Notifications${unreadCount ? `, ${unreadBadge} unread` : ""}`}
            >
              <span className="relative">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute -right-2 -top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-accent-fill px-1 text-xs font-bold text-white">
                    {unreadBadge}
                  </span>
                )}
              </span>
              <span>Activity</span>
            </NavLink>
            <NavLink
              to="/chat"
              className={mobileNavLinkClass}
              aria-label="Messages"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
              </svg>
              <span>Messages</span>
            </NavLink>
            <NavLink to="/settings" className={mobileNavLinkClass} aria-label="Settings">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                <circle cx="12" cy="12" r="3" />
                <path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
              </svg>
              <span>Settings</span>
            </NavLink>
          </div>
        </nav>
      )}
    </>
  );
}
