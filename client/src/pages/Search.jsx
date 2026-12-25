import { handleTabListKeyDown } from "../utils/accessibility.js";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api/axios.js";
import Avatar from "../components/Avatar.jsx";
import VerificationBadges from "../components/VerificationBadges.jsx";
import PostCard from "../components/PostCard.jsx";
import BotBadge from "../components/BotBadge.jsx";

export default function Search() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState(initialQuery.startsWith("#") ? "posts" : "people");
  const [users, setUsers] = useState([]);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const trimmedQuery = query.trim();
  const hashtag = trimmedQuery.match(/^#([\p{L}\p{N}_]{1,50})$/u)?.[1];

  useEffect(() => {
    const nextQuery = searchParams.get("q") || "";
    setQuery(nextQuery);
    if (nextQuery.startsWith("#")) setActiveTab("posts");
  }, [searchParams]);

  useEffect(() => {
    if (trimmedQuery.length < 2 && !hashtag) {
      setUsers([]);
      setPosts([]);
      setLoading(false);
      setError("");
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get(
          activeTab === "people" ? "/users/search" : "/posts/search",
          {
          params: activeTab === "posts" && hashtag
            ? { tag: hashtag }
            : { q: trimmedQuery },
          signal: controller.signal,
          }
        );
        if (activeTab === "people") setUsers(response.data.users);
        else setPosts(response.data.posts);
      } catch (requestError) {
        if (requestError.code !== "ERR_CANCELED") {
          setError(requestError.response?.data?.message || `Could not search for ${activeTab}.`);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [activeTab, hashtag, trimmedQuery]);

  const resultsCount = activeTab === "people" ? users.length : posts.length;

  const handleUserHidden = (userId, action) => {
    if (action === "block") {
      setPosts((current) => current.filter((post) => post.author?._id !== userId));
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
      <header className="mb-5">
        <h1 className="text-2xl font-extrabold text-ink">Search SocialX</h1>
        <p className="mt-1 text-sm text-subtext">
          Find people by name or username, or search posts by their text.
        </p>
      </header>

      <div role="tablist" onKeyDown={handleTabListKeyDown} aria-label="Search type" className="mb-4 grid grid-cols-2 rounded-xl border border-border bg-surface p-1">
        {[
          { id: "people", label: "People" },
          { id: "posts", label: "Posts" },
        ].map((tab) => (
          <button
            key={tab.id}
            id={`search-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1}
            aria-controls={`search-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? "bg-brand-fill text-white"
                : "text-subtext hover:bg-muted hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <label htmlFor="social-search" className="sr-only">
        {activeTab === "people" ? "Search by name or username" : "Search post text"}
      </label>
      <div className="relative">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-subtext">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          id="social-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            const nextQuery = event.target.value.slice(0, 60);
            setQuery(nextQuery);
            if (nextQuery.trim().startsWith("#")) setActiveTab("posts");
          }}
          placeholder={activeTab === "people" ? "Search name or username" : "Search posts by text"}
          className="min-h-12 w-full rounded-xl border border-border bg-surface pl-12 pr-4 text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      {trimmedQuery.length < 2 && !hashtag && (
        <p className="py-10 text-center text-sm text-subtext">
          Type at least 2 characters to search {activeTab === "people" ? "people" : "posts"}.
        </p>
      )}
      {loading && <p role="status" className="py-8 text-center text-sm text-subtext">Searching...</p>}
      {error && <p role="alert" className="py-8 text-center text-sm text-accent">{error}</p>}
      {!loading && !error && (trimmedQuery.length >= 2 || hashtag) && resultsCount === 0 && (
        <p className="py-10 text-center text-sm text-subtext">
          No {activeTab === "people" ? "people" : "posts"} found for “{trimmedQuery}”.
        </p>
      )}

      <section
        id={`search-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`search-tab-${activeTab}`}
        className="mt-4"
      >
        {activeTab === "people" ? (
          <ul className="space-y-3">
            {users.map((profile) => (
              <li key={profile._id}>
                <Link
                  to={`/profile/${encodeURIComponent(profile.username)}`}
                  className="flex min-h-20 items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50 hover:bg-muted"
                >
                  <Avatar
                    username={profile.displayName || profile.username}
                    color={profile.avatarColor}
                    profilePhoto={profile.profilePhoto}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      <span className="truncate">{profile.displayName || profile.username}</span>
                      <VerificationBadges emailVerified={profile.emailVerified} />
                      <BotBadge isBot={profile.isBot} botLabel={profile.botLabel} />
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-subtext">@{profile.username}</span>
                  </span>
                  {profile.isFollowing && (
                    <span className="shrink-0 rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                      Following
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div>
            {posts.map((post) => (
              <PostCard key={post._id} post={post} onUserHidden={handleUserHidden} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
