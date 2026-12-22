import { Routes, Route, Link, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import Navbar from "./components/Navbar.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import Feed from "./pages/Feed.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Profile from "./pages/Profile.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Settings from "./pages/Settings.jsx";
import Search from "./pages/Search.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import InAppNotifications from "./components/InAppNotifications.jsx";
import ChatDock from "./components/ChatDock.jsx";
import NetworkStatusBanner from "./components/NetworkStatusBanner.jsx";
import PwaUpdateToast from "./components/PwaUpdateToast.jsx";
import Notifications from "./pages/Notifications.jsx";
import PostDetail from "./pages/PostDetail.jsx";
import DesktopInstallNotice from "./components/DesktopInstallNotice.jsx";
import PageAnnouncement from "./components/PageAnnouncement.jsx";

export default function App() {
  const { user, sessionNotice, dismissSessionNotice } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [messagesCollapsed, setMessagesCollapsed] = useState(true);
  const messagesPage = pathname === "/chat" || pathname.startsWith("/chat/");
  const openDesktopMessages = () => {
    setMessagesCollapsed(false);
    if (messagesPage) navigate("/");
  };

  return (
    <div className={`app-shell min-h-screen bg-muted ${user ? "pb-20 sm:pb-0" : ""}`}>
      <PageAnnouncement />
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:text-ink"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}>Skip to main content</a>
      <Navbar onOpenDesktopMessages={openDesktopMessages} />
      <NetworkStatusBanner />
      <PwaUpdateToast />
      {sessionNotice && (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 z-[80] flex w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-ink shadow-lg sm:bottom-5"
        >
          <span className="min-w-0 flex-1">{sessionNotice}</span>
          <Link
            to="/login"
            onClick={dismissSessionNotice}
            className="shrink-0 font-semibold text-brand hover:underline"
          >
            Log in
          </Link>
          <button
            type="button"
            onClick={dismissSessionNotice}
            aria-label="Dismiss session notice"
            className="shrink-0 rounded-full px-2 py-1 text-subtext hover:bg-muted"
          >
            ×
          </button>
        </div>
      )}
      {user && <InAppNotifications />}
      {user && <DesktopInstallNotice />}
      <div className={user && !messagesPage && !messagesCollapsed
        ? "xl:grid xl:gap-6 xl:pr-6 xl:grid-cols-[minmax(0,1fr)_340px]"
        : ""}>
      <main id="main-content" tabIndex={-1} className="min-w-0">
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Feed />
            </ProtectedRoute>
          }
        />
        <Route
          path="/post/:id"
          element={<ProtectedRoute><PostDetail /></ProtectedRoute>}
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/search"
          element={
            <ProtectedRoute>
              <Search />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <Notifications />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat"
          element={
            <ProtectedRoute>
              <span />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat/:username"
          element={
            <ProtectedRoute>
              <span />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/profile/:username" element={<Profile />} />
        <Route path="*" element={<p className="text-center text-subtext py-20">Page not found.</p>} />
      </Routes>
      {user && messagesPage && <ChatDock page collapsed={messagesCollapsed}
        onToggleCollapsed={() => setMessagesCollapsed((value) => !value)} />}
      </main>
      {user && !messagesPage && <ChatDock page={false} collapsed={messagesCollapsed}
        onToggleCollapsed={() => setMessagesCollapsed((value) => !value)} />}
      </div>
    </div>
  );
}
