import { useEffect, useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import PostForm from "../components/PostForm.jsx";
import PostCard from "../components/PostCard.jsx";
import AppSetupPrompt from "../components/AppSetupPrompt.jsx";

const FEED_REFRESH_INTERVAL = 30_000;

export default function Feed() {
  const { user } = useAuth();
  const interestsKey = user?.interests?.join("|") || "";
  const [feedType, setFeedType] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    let requestInFlight = false;
    setLoading(true);
    setError("");
    const refreshFeed = async (initialLoad = false) => {
      if (requestInFlight || (!initialLoad && document.visibilityState === "hidden")) return;
      requestInFlight = true;
      try {
        const res = await api.get("/posts", { params: { feed: feedType } });
        if (!active) return;
        setPosts(res.data.posts);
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
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [feedType, user?.id, interestsKey]);

  const handlePostCreated = (newPost) => {
    if (feedType === "all") {
      setPosts((prev) => [newPost, ...prev]);
      void api
        .get("/posts", { params: { feed: feedType } })
        .then((res) => setPosts(res.data.posts))
        .catch(() => setRefreshError(true));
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
      <PostForm onPostCreated={handlePostCreated} />
      <AppSetupPrompt />

      <div
        role="tablist"
        aria-label="Choose feed"
        className="mb-4 grid grid-cols-2 rounded-xl border border-border bg-surface p-1 shadow-sm"
      >
        {[
          { id: "all", label: "For You" },
          { id: "following", label: "Following" },
        ].map((feed) => (
          <button
            key={feed.id}
            id={`feed-tab-${feed.id}`}
            type="button"
            role="tab"
            aria-selected={feedType === feed.id}
            aria-controls="feed-posts"
            onClick={() => setFeedType(feed.id)}
            className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition-colors sm:text-base ${
              feedType === feed.id
                ? "bg-brand text-white shadow-sm"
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
    </div>
  );
}
