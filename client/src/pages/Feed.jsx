import { useEffect, useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import PostForm from "../components/PostForm.jsx";
import PostCard from "../components/PostCard.jsx";

const FEED_REFRESH_INTERVAL = 30_000;

export default function Feed() {
  const { user } = useAuth();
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
    const refreshFeed = async (initialLoad = false) => {
      if (requestInFlight || (!initialLoad && document.visibilityState === "hidden")) return;
      requestInFlight = true;
      try {
        const res = await api.get("/posts");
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
  }, [user?.id]);

  const handlePostCreated = (newPost) => {
    setPosts((prev) => [newPost, ...prev]);
  };

  const handlePostDeleted = (postId) => {
    setPosts((prev) => prev.filter((p) => p._id !== postId));
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <PostForm onPostCreated={handlePostCreated} />

      {loading && <p className="text-center text-subtext py-10">Loading feed...</p>}
      {error && <p className="text-center text-accent py-10">{error}</p>}
      {refreshError && !error && (
        <p role="status" className="text-center text-subtext text-sm py-2">
          Could not refresh the feed. It will try again automatically.
        </p>
      )}

      {!loading && !error && posts.length === 0 && (
        <p className="text-center text-subtext py-10">
          No posts yet. Be the first to share something!
        </p>
      )}

      {posts.map((post) => (
        <PostCard key={post._id} post={post} onPostDeleted={handlePostDeleted} />
      ))}
    </div>
  );
}
