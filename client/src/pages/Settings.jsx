import { preferredScrollBehavior } from "../utils/accessibility.js";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api/axios.js";
import AppSetupPrompt from "../components/AppSetupPrompt.jsx";
import AccessibilitySettings from "../components/AccessibilitySettings.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";

export default function Settings() {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [searchParams] = useSearchParams();
  const [topicsDraft, setTopicsDraft] = useState((user?.interests || []).join("\n"));
  const [savingTopics, setSavingTopics] = useState(false);
  const [topicsError, setTopicsError] = useState("");
  const [topicsSaved, setTopicsSaved] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.displayName || "");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailStatus, setEmailStatus] = useState("");
  const [emailError, setEmailError] = useState("");
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [mutedUsers, setMutedUsers] = useState([]);
  const [loadingModeration, setLoadingModeration] = useState(true);
  const [moderationError, setModerationError] = useState("");
  const [moderationAction, setModerationAction] = useState("");

  const loadModerationLists = async () => {
    setLoadingModeration(true);
    setModerationError("");
    try {
      const { data } = await api.get("/users/me/moderation");
      setBlockedUsers(data.blockedUsers);
      setMutedUsers(data.mutedUsers);
    } catch (error) {
      setModerationError(
        error.response?.data?.message || "Could not load blocked and muted accounts."
      );
    } finally {
      setLoadingModeration(false);
    }
  };

  useEffect(() => {
    void loadModerationLists();
  }, []);

  useEffect(() => {
    if (searchParams.get("verifyEmail") !== "1") return;
    document.getElementById("email-verification")?.scrollIntoView({
      behavior: preferredScrollBehavior(),
      block: "center",
    });
  }, [searchParams]);

  const handleModerationToggle = async (target, action) => {
    const key = `${action}-${target._id}`;
    setModerationAction(key);
    setModerationError("");
    try {
      await api.post(`/users/${target._id}/${action}`);
      await loadModerationLists();
    } catch (error) {
      setModerationError(
        error.response?.data?.message || `Could not update @${target.username}.`
      );
    } finally {
      setModerationAction("");
    }
  };

  const handleSaveName = async (event) => {
    event.preventDefault();
    setSavingName(true);
    setNameError("");
    try {
      const { data } = await api.patch("/users/me", { displayName: nameDraft });
      setUser(data.user);
      setNameDraft(data.user.displayName || "");
    } catch (error) {
      setNameError(error.response?.data?.message || "Could not save your name.");
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveTopics = async (event) => {
    event.preventDefault();
    const interests = topicsDraft
      .split(/[\n,]/)
      .map((topic) => topic.trim())
      .filter(Boolean);

    if (interests.length > 10 || interests.some((topic) => topic.length > 40)) {
      setTopicsSaved(false);
      setTopicsError("Add up to 10 topics, each 40 characters or fewer.");
      return;
    }

    setSavingTopics(true);
    setTopicsError("");
    setTopicsSaved(false);
    try {
      const { data } = await api.patch("/users/me", { interests });
      setUser(data.user);
      setTopicsDraft((data.user.interests || []).join("\n"));
      setTopicsSaved(true);
    } catch (error) {
      setTopicsError(error.response?.data?.message || "Could not save your topics.");
    } finally {
      setSavingTopics(false);
    }
  };

  const handleRequestEmailCode = async () => {
    setSendingEmailCode(true);
    setEmailError("");
    setEmailStatus("");
    try {
      const { data } = await api.post("/users/me/verification/email/request");
      setEmailStatus(data.message);
    } catch (error) {
      setEmailError(error.response?.data?.message || "Could not send an email code.");
    } finally {
      setSendingEmailCode(false);
    }
  };

  const handleVerifyEmail = async (event) => {
    event.preventDefault();
    setVerifyingEmail(true);
    setEmailError("");
    setEmailStatus("");
    try {
      const { data } = await api.post("/users/me/verification/email/confirm", { code: emailCode });
      setUser((current) => ({ ...current, ...data.user }));
      setEmailCode("");
      setEmailStatus("Email verified.");
    } catch (error) {
      setEmailError(error.response?.data?.message || "Could not verify your email.");
    } finally {
      setVerifyingEmail(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-subtext">
          Personalize SocialX for the way you use it.
        </p>
      </header>

      <div className="space-y-5">
        <section
          aria-labelledby="appearance-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="appearance-heading" className="text-lg font-bold text-ink">
            Appearance
          </h2>
          <p className="mt-1 text-sm text-subtext">
            Choose the display mode for this device.
          </p>
          <div role="radiogroup" aria-labelledby="appearance-heading" className="mt-4 grid grid-cols-2 gap-3">
            {[
              { id: "light", label: "Light", icon: "☀" },
              { id: "dark", label: "Dark", icon: "☾" },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={theme === option.id}
                onClick={() => setTheme(option.id)}
                className={`min-h-12 rounded-xl border px-4 py-3 text-left font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-brand ${
                  theme === option.id
                    ? "border-brand bg-brand-light text-ink"
                    : "border-border bg-surface text-subtext hover:bg-muted"
                }`}
              >
                <span aria-hidden="true" className="mr-2">{option.icon}</span>
                {option.label}
                {theme === option.id && (
                  <span className="ml-2 text-xs font-medium text-brand">Selected</span>
                )}
              </button>
            ))}
          </div>
        </section>

        <AccessibilitySettings />

        <section
          aria-labelledby="feed-topics-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="feed-topics-heading" className="text-lg font-bold text-ink">
            Your For You feed
          </h2>
          <p className="mt-1 text-sm text-subtext">
            Add topics you care about. SocialX combines these with topic signals
            from your posts and accounts you follow to rank the For You feed.
          </p>
          <form onSubmit={handleSaveTopics} className="mt-4">
            <label htmlFor="settings-topics" className="text-sm font-semibold text-ink">
              Topics
            </label>
            <textarea
              id="settings-topics"
              value={topicsDraft}
              onChange={(event) => {
                setTopicsDraft(event.target.value);
                setTopicsError("");
                setTopicsSaved(false);
              }}
              rows={4}
              maxLength={500}
              placeholder={"Technology\nTravel\nCooking"}
              className="mt-2 w-full rounded-xl border border-border bg-surface px-3 py-3 text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-subtext">
                Separate topics with a new line or comma. Up to 10 topics, 40 characters each.
              </p>
              <button
                type="submit"
                disabled={savingTopics}
                className="min-h-11 w-full rounded-full bg-brand-fill px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {savingTopics ? "Saving..." : "Save topics"}
              </button>
            </div>
            {topicsError && (
              <p role="alert" className="mt-3 text-sm text-accent">{topicsError}</p>
            )}
            {topicsSaved && (
              <p role="status" className="mt-3 text-sm text-brand">Feed topics saved.</p>
            )}
          </form>
        </section>

        <section
          aria-labelledby="notifications-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="notifications-heading" className="text-lg font-bold text-ink">
            App and notifications
          </h2>
          <p className="mt-1 text-sm text-subtext">
            Install SocialX on supported devices and manage push notifications.
            Notifications are opt-in and may require installing the app first.
          </p>
          <div className="mt-4">
            <AppSetupPrompt />
          </div>
        </section>

        <section
          id="email-verification"
          aria-labelledby="verification-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="verification-heading" className="text-lg font-bold text-ink">
            Identity and verification
          </h2>
          <p className="mt-1 text-sm text-subtext">
            Verify the email address on your account. Verification codes expire after 10 minutes.
          </p>

          <div className="mt-4 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-ink">Email address</h3>
                <p className="text-sm text-subtext">{user?.email}</p>
              </div>
              {user?.emailVerified ? (
                <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                  Verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestEmailCode}
                  disabled={sendingEmailCode}
                  className="min-h-10 rounded-full border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-light disabled:opacity-50"
                >
                  {sendingEmailCode ? "Sending..." : "Send email code"}
                </button>
              )}
            </div>
            {!user?.emailVerified && emailStatus.includes("sent") && (
              <form onSubmit={handleVerifyEmail} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <label htmlFor="email-verification-code" className="sr-only">Email verification code</label>
                <input
                  id="email-verification-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={emailCode}
                  onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit email code"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-ink placeholder:text-subtext"
                />
                <button
                  type="submit"
                  disabled={verifyingEmail || emailCode.length !== 6}
                  className="min-h-11 rounded-full bg-brand-fill px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {verifyingEmail ? "Verifying..." : "Verify email"}
                </button>
              </form>
            )}
            {emailStatus && <p role="status" className="mt-2 text-sm text-brand">{emailStatus}</p>}
            {emailError && <p role="alert" className="mt-2 text-sm text-accent">{emailError}</p>}
          </div>

        </section>

        <section
          aria-labelledby="moderation-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="moderation-heading" className="text-lg font-bold text-ink">
            Blocked &amp; muted accounts
          </h2>
          <p className="mt-1 text-sm text-subtext">
            Blocked accounts cannot follow, message, or reply to you. Muted accounts’ posts are hidden from your feeds.
          </p>
          {loadingModeration && (
            <p role="status" className="mt-4 text-sm text-subtext">Loading accounts...</p>
          )}
          {moderationError && (
            <p role="alert" className="mt-4 text-sm text-accent">{moderationError}</p>
          )}
          {!loadingModeration && !moderationError && (
            <div className="mt-4 space-y-4">
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">Blocked</h3>
                {blockedUsers.length ? (
                  <ul className="space-y-2">
                    {blockedUsers.map((account) => (
                      <li key={account._id} className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2">
                        <Link to={`/profile/${encodeURIComponent(account.username)}`} className="min-w-0 truncate text-sm font-medium text-ink hover:underline">
                          @{account.username}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleModerationToggle(account, "block")}
                          disabled={moderationAction === `block-${account._id}`}
                          className="min-h-9 shrink-0 rounded-full border border-border px-4 text-sm font-semibold text-brand disabled:opacity-50"
                        >
                          {moderationAction === `block-${account._id}` ? "Saving..." : "Unblock"}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-subtext">No blocked accounts.</p>}
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">Muted</h3>
                {mutedUsers.length ? (
                  <ul className="space-y-2">
                    {mutedUsers.map((account) => (
                      <li key={account._id} className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2">
                        <Link to={`/profile/${encodeURIComponent(account.username)}`} className="min-w-0 truncate text-sm font-medium text-ink hover:underline">
                          @{account.username}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleModerationToggle(account, "mute")}
                          disabled={moderationAction === `mute-${account._id}`}
                          className="min-h-9 shrink-0 rounded-full border border-border px-4 text-sm font-semibold text-brand disabled:opacity-50"
                        >
                          {moderationAction === `mute-${account._id}` ? "Saving..." : "Unmute"}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-subtext">No muted accounts.</p>}
              </div>
            </div>
          )}
        </section>

        <section
          aria-labelledby="account-heading"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
        >
          <h2 id="account-heading" className="text-lg font-bold text-ink">
            Account
          </h2>
          <form onSubmit={handleSaveName} className="mt-4">
            <label htmlFor="display-name" className="text-sm font-semibold text-ink">
              Name
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="display-name"
                type="text"
                autoComplete="name"
                maxLength={50}
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                placeholder={user?.username}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-ink placeholder:text-subtext"
              />
              <button
                type="submit"
                disabled={savingName}
                className="min-h-11 rounded-full border border-brand px-5 text-sm font-semibold text-brand hover:bg-brand-light disabled:opacity-50"
              >
                {savingName ? "Saving..." : "Save name"}
              </button>
            </div>
            {nameError && <p role="alert" className="mt-2 text-sm text-accent">{nameError}</p>}
          </form>
          <p className="mt-3 break-all text-sm text-subtext">
            Username: <strong className="font-medium text-ink">@{user?.username}</strong>
          </p>
          <Link
            to={`/profile/${encodeURIComponent(user?.username || "")}`}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border border-brand px-5 text-sm font-semibold text-brand hover:bg-brand-light"
          >
            Manage profile and photo
          </Link>
        </section>
      </div>
    </div>
  );
}
