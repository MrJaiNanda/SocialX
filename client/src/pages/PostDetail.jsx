import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../api/axios.js";
import PostCard from "../components/PostCard.jsx";

export default function PostDetail() {
  const { id } = useParams();
  const [post, setPost] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setPost(null);
    setError("");
    api.get("/posts/" + encodeURIComponent(id)).then(({ data }) => {
      if (active) setPost(data.post);
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.message || "Could not load this post.");
    });
    return () => { active = false; };
  }, [id]);
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <Link to="/" className="mb-4 inline-block text-sm font-semibold text-brand">← Back to feed</Link>
      {error ? <p role="alert">{error}</p> : post
        ? <PostCard key={post._id} post={post} onPostDeleted={() => { setPost(null); setError("Post deleted."); }} />
        : <p>Loading post...</p>}
    </div>
  );
}
