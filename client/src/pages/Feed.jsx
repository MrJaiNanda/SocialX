import { handleTabListKeyDown } from "../utils/accessibility.js";
import { useEffect, useRef, useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import PostForm from "../components/PostForm.jsx";
import PostCard from "../components/PostCard.jsx";
import AppSetupPrompt from "../components/AppSetupPrompt.jsx";
import { Link } from "react-router-dom";

const FEED_REFRESH_INTERVAL = 30_000;

export default function Feed() {
  const { user } = useAuth();
  const interestsKey = user?.interests?.join("|") || "";
  const [feedType, setFeedType] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [includeBots, setIncludeBots] = useState(() =>
    localStorage.getItem("socialx_include_bots") !== "false"
  );
  const generation = useRef(0);
  const loadedMore = useRef(false);

  useEffect(() => {
    let active = true;
    generation.current += 1;
    loadedMore.current = false;
    setNextCursor(null);
    setLoadingMore(false);
    setMoreError("");
    let requestInFlight = false;
    setLoading(true);
    setError("");
    const refreshFeed = async (initialLoad = false) => {
      if (requestInFlight || (!initialLoad && document.visibilityState === "hidden")) return;
      requestInFlight = true;
      try {
        const res = await api.get("/posts", {
          params: { feed: feedType, includeBots: includeBots ? "true" : "false" },
        });
        if (!active) return;
        setPosts((previous) => loadedMore.current
          ? mergePosts(res.data.posts, previous)
          : res.data.posts);
        if (!loadedMore.current) setNextCursor(res.data.nextCursor);
        setError("");
        setRefreshError(false);
      } catch {
        if (!active) return;
        if (initialLoad) setError("Could not load the feed. Try refreshing the page.");
        else setRefreshError(true);
      } finally {
        requestInFlight = false;
        if (active && initialLoad) setLoading(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshFeed();
    };

    void refreshFeed(true);
    const intervalId = setInterval(() => void refreshFeed(), FEED_REFRESH_INTERVAL);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      generation.current += 1;
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [feedType, includeBots, user?.id, interestsKey]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const currentGeneration = generation.current;
    setLoadingMore(true);
    setMoreError("");
    try {
      const { data } = await api.get("/posts", {
        params: { feed: feedType, cursor: nextCursor, includeBots: includeBots ? "true" : "false" },
      });
      if (currentGeneration !== generation.current) return;
      loadedMore.current = true;
      setPosts((previous) => mergePosts(previous, data.posts));
      setNextCursor(data.nextCursor);
    } catch {
      if (currentGeneration === generation.current) setMoreError("Could not load more posts.");
    } finally {
      if (currentGeneration === generation.current) setLoadingMore(false);
    }
  };

  const handlePostCreated = (newPost) => {
    if (feedType === "all") {
      setPosts((prev) => [newPost, ...prev]);
    }
  };

  const handlePostDeleted = (postId) => {
    setPosts((prev) => prev.filter((p) => p._id !== postId));
  };

  const handleUserHidden = (userId) => {
    setPosts((prev) => prev.filter((post) => post.author?._id !== userId));
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      {user ? (
        <>
          <PostForm onPostCreated={handlePostCreated} />
          <AppSetupPrompt />
        </>
      ) : (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-brand/20 bg-brand-light p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink">
            <strong>Welcome to SocialX.</strong> Browse posts freely. Join to like, comment, and follow.
          </p>
          <div className="flex gap-2">
            <Link to="/login" className="rounded-full border border-brand px-4 py-2 text-sm font-semibold text-brand">Log in</Link>
            <Link to="/register" className="rounded-full bg-brand-fill px-4 py-2 text-sm font-semibold text-white">Sign up</Link>
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2">
        <div>
          <p className="text-sm font-semibold text-ink">People and automated accounts</p>
          <p className="text-xs text-subtext">Daily bot schedule: 09:00, 12:00, 15:00, 18:00 IST</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={includeBots}
          onClick={() => {
            const next = !includeBots;
            setIncludeBots(next);
            localStorage.setItem("socialx_include_bots", String(next));
          }}
          className={`relative h-7 w-12 rounded-full transition-colors ${includeBots ? "bg-brand-fill" : "bg-slate-300"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${includeBots ? "left-6" : "left-1"}`} />
        </button>
      </div>

      <div
        role="tablist" onKeyDown={handleTabListKeyDown}
        aria-label="Choose feed"
        className="mb-4 grid grid-cols-2 rounded-xl border border-border bg-surface p-1 shadow-sm"
      >
        {(user ? [
          { id: "all", label: "For You" },
          { id: "following", label: "Following" },
        ] : [
          { id: "all", label: "For You" },
        ]).map((feed) => (
          <button
            key={feed.id}
            id={`feed-tab-${feed.id}`}
            type="button"
            role="tab"
            aria-selected={feedType === feed.id} tabIndex={feedType === feed.id ? 0 : -1}
            aria-controls="feed-posts"
            onClick={() => setFeedType(feed.id)}
            className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition-colors sm:text-base ${
              feedType === feed.id
                ? "bg-brand-fill text-white shadow-sm"
                : "text-subtext hover:bg-muted hover:text-ink"
            }`}
          >
            {feed.label}
          </button>
        ))}
      </div>
      <p className="mb-3 text-center text-xs text-subtext">
        {feedType === "following"
          ? "Newest posts from accounts you follow"
          : "Ranked by your topics and recent activity"}
      </p>

      {loading && <p className="text-center text-subtext py-10">Loading feed...</p>}
      {error && <p className="text-center text-accent py-10">{error}</p>}
      {refreshError && !error && (
        <p role="status" className="text-center text-subtext text-sm py-2">
          Could not refresh the feed. It will try again automatically.
        </p>
      )}

      {!loading && !error && posts.length === 0 && (
        <p className="text-center text-subtext py-10">
          {feedType === "following"
            ? "No posts from accounts you follow yet. Follow people to see their posts here."
            : "No posts yet. Be the first to share something!"}
        </p>
      )}

      <div id="feed-posts" role="tabpanel" aria-labelledby={`feed-tab-${feedType}`}>
        {posts.map((post) => (
          <PostCard
            key={post._id}
            post={post}
            onPostDeleted={handlePostDeleted}
            onUserHidden={handleUserHidden}
          />
        ))}
      </div>
      {moreError && <p role="alert" className="text-center text-sm text-accent">{moreError}</p>}
      {nextCursor && (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore}
          className="mx-auto mt-4 block rounded-full bg-brand-fill px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {loadingMore ? "Loading..." : "Load more posts"}
        </button>
      )}
    </div>
  );
}

function mergePosts(first, second) {
  const seen = new Set(first.map((post) => post._id));
  return [...first, ...second.filter((post) => !seen.has(post._id))];
}
