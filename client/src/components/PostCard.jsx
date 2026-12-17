import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "./Avatar.jsx";
import MediaPicker, { MediaAttachment } from "./MediaPicker.jsx";
import AttachmentPicker from "./AttachmentPicker.jsx";
import { createMediaFormData } from "../utils/media.js";

// Turns a timestamp into something readable like "3m ago" or "Jul 12".
function formatTime(dateString) {
  const date = new Date(dateString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 60 * 24) return `${Math.floor(diffMins / 60)}h ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function PostCard({ post, onPostDeleted }) {
  const { user } = useAuth();
  const [likes, setLikes] = useState(post.likes || []);
  const [comments, setComments] = useState(post.comments || []);
  const [postText, setPostText] = useState(post.text);
  const [postMedia, setPostMedia] = useState(post.media || null);
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentMedia, setCommentMedia] = useState(null);
  const [newCommentError, setNewCommentError] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [commentUploadProgress, setCommentUploadProgress] = useState(0);
  const [editingPost, setEditingPost] = useState(false);
  const [postDraft, setPostDraft] = useState(post.text);
  const [postDraftMedia, setPostDraftMedia] = useState(post.media || null);
  const [savingPost, setSavingPost] = useState(false);
  const [postUploadProgress, setPostUploadProgress] = useState(0);
  const [postError, setPostError] = useState("");
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentDraftMedia, setCommentDraftMedia] = useState(null);
  const [savingComment, setSavingComment] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [deletingCommentId, setDeletingCommentId] = useState(null);
  const [deleteCommentError, setDeleteCommentError] = useState("");
  const [pressFocused, setPressFocused] = useState(false);
  const pressTimer = useRef(null);

  useEffect(() => setLikes(post.likes || []), [post.likes]);
  useEffect(() => setComments(post.comments || []), [post.comments]);
  useEffect(() => () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  }, []);
  useEffect(() => {
    if (!editingPost) {
      setPostText(post.text);
      setPostMedia(post.media || null);
    }
  }, [editingPost, post.media, post.text]);

  const isLiked = user && likes.some((id) => id === user.id || id?._id === user.id);
  const isOwnPost = user && post.author?._id === user.id;

  const handleCardPointerDown = (event) => {
    if (
      event.pointerType !== "touch" ||
      event.target.closest("button, a, input, textarea, select, form, [contenteditable='true']")
    ) return;

    const card = event.currentTarget;
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      setPressFocused(true);
      card.focus({ preventScroll: true });
    }, 500);
  };

  const handleCardPointerEnd = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    setPressFocused(false);
  };

  const handleSavePost = async (e) => {
    e.preventDefault();
    if (!postDraft.trim() && !postDraftMedia) return;

    setSavingPost(true);
    setPostError("");
    try {
      const res = await api.patch(
        `/posts/${post._id}`,
        createMediaFormData(postDraft, postDraftMedia, { preserveLegacyMedia: true }),
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setPostUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setPostText(res.data.post.text);
      setPostMedia(res.data.post.media || null);
      setEditingPost(false);
    } catch (err) {
      setPostError(err.response?.data?.message || "Could not update this post.");
    } finally {
      setSavingPost(false);
      setPostUploadProgress(0);
    }
  };

  const handleSaveComment = async (e, commentId) => {
    e.preventDefault();
    if (!commentDraft.trim() && !commentDraftMedia) return;

    setSavingComment(true);
    setCommentError("");
    try {
      const res = await api.patch(
        `/posts/${post._id}/comments/${commentId}`,
        createMediaFormData(commentDraft, commentDraftMedia, { preserveLegacyMedia: true }),
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setCommentUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setComments((prev) =>
        prev.map((comment) => comment._id === commentId ? res.data.comment : comment)
      );
      setEditingCommentId(null);
      setCommentDraft("");
      setCommentDraftMedia(null);
    } catch (err) {
      setCommentError(err.response?.data?.message || "Could not update this reply.");
    } finally {
      setSavingComment(false);
      setCommentUploadProgress(0);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!confirm("Delete this reply?")) return;
    setDeletingCommentId(commentId);
    setDeleteCommentError("");
    try {
      await api.delete(`/posts/${post._id}/comments/${commentId}`);
      setComments((prev) => prev.filter((comment) => comment._id !== commentId));
      if (editingCommentId === commentId) setEditingCommentId(null);
    } catch (err) {
      setDeleteCommentError(err.response?.data?.message || "Could not delete this reply.");
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleLike = async () => {
    if (!user) return;
    // Update instantly, then confirm with the server (optimistic update)
    const wasLiked = isLiked;
    setLikes((prev) =>
      wasLiked ? prev.filter((id) => id !== user.id) : [...prev, user.id]
    );
    try {
      await api.post(`/posts/${post._id}/like`);
    } catch {
      // Revert if the request failed
      setLikes((prev) =>
        wasLiked ? [...prev, user.id] : prev.filter((id) => id !== user.id)
      );
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() && !commentMedia) return;
    setNewCommentError("");
    setSendingComment(true);
    try {
      const res = await api.post(
        `/posts/${post._id}/comments`,
        createMediaFormData(commentText, commentMedia),
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setCommentUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setComments(res.data.comments);
      setCommentText("");
      setCommentMedia(null);
    } catch (err) {
      setNewCommentError(err.response?.data?.message || "Could not send this reply. Please try again.");
    } finally {
      setSendingComment(false);
      setCommentUploadProgress(0);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this post?")) return;
    try {
      await api.delete(`/posts/${post._id}`);
      onPostDeleted(post._id);
    } catch {
      alert("Could not delete this post.");
    }
  };

  return (
    <article
      tabIndex={0}
      aria-label={`Post by ${post.author?.username || "Unknown"}`}
      onPointerDown={handleCardPointerDown}
      onPointerUp={handleCardPointerEnd}
      onPointerCancel={handleCardPointerEnd}
      className={`bg-surface border border-border rounded-2xl p-4 mb-4 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
        pressFocused ? "relative z-10 scale-[1.01] ring-2 ring-brand shadow-lg" : ""
      }`}
    >
      <div className="flex gap-3">
        <Avatar username={post.author?.username} color={post.author?.avatarColor} profilePhoto={post.author?.profilePhoto} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <Link
              to={`/profile/${post.author?.username}`}
              className="font-semibold text-ink hover:underline"
            >
              {post.author?.username || "Unknown"}
            </Link>
            <div className="flex items-center gap-2">
              <span className="text-xs text-subtext">{formatTime(post.createdAt)}</span>
              {isOwnPost && (
                <>
                  <button
                    onClick={() => {
                      setPostDraft(postText);
                      setPostDraftMedia(postMedia);
                      setPostError("");
                      setEditingPost(true);
                    }}
                    className="text-xs text-subtext hover:text-brand"
                    aria-label="Edit post"
                  >
                    Edit
                  </button>
                  <button
                    onClick={handleDelete}
                    className="text-xs text-subtext hover:text-accent"
                    aria-label="Delete post"
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          </div>

          {editingPost ? (
            <form onSubmit={handleSavePost} className="mt-2">
              <textarea
                value={postDraft}
                onChange={(e) => setPostDraft(e.target.value.slice(0, 500))}
                rows={3}
                maxLength={500}
                aria-label="Edit post text"
                className="w-full resize-y bg-muted rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <MediaPicker media={postDraftMedia} onChange={setPostDraftMedia} />
              <AttachmentPicker media={postDraftMedia} onChange={setPostDraftMedia} />
              <MediaAttachment media={postDraftMedia} />
              {postError && <p role="alert" className="text-accent text-sm mt-1">{postError}</p>}
              <div className="flex justify-end gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => setEditingPost(false)}
                  className="text-sm text-subtext hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={(!postDraft.trim() && !postDraftMedia) || savingPost}
                  className="text-sm font-semibold text-brand disabled:opacity-40"
                >
                  {savingPost ? postUploadProgress ? `Uploading ${postUploadProgress}%` : "Saving..." : "Save"}
                </button>
              </div>
            </form>
          ) : (
            <>
              {postText && <p className="text-ink mt-1 whitespace-pre-wrap break-words">{postText}</p>}
              <MediaAttachment media={postMedia} />
            </>
          )}

          <div className="flex items-center gap-5 mt-3 text-sm">
            <button
              onClick={handleLike}
              className={`flex items-center gap-1.5 font-medium transition-colors ${
                isLiked ? "text-accent" : "text-subtext hover:text-accent"
              }`}
            >
              <span aria-hidden="true">{isLiked ? "♥" : "♡"}</span>
              {likes.length > 0 ? likes.length : "Like"}
            </button>
            <button
              onClick={() => setShowComments((current) => {
                if (current) setCommentMedia(null);
                return !current;
              })}
              className="flex items-center gap-1.5 font-medium text-subtext hover:text-brand transition-colors"
            >
              💬 {comments.length > 0 ? comments.length : "Comment"}
            </button>
          </div>

          {showComments && (
            <div className="mt-3 border-t border-border pt-3 space-y-2">
              {comments.map((c) => (
                <div key={c._id} className="flex gap-2 items-start text-sm">
                  <Avatar username={c.user?.username} color={c.user?.avatarColor} profilePhoto={c.user?.profilePhoto} size="sm" />
                  <div className="min-w-0 flex-1">
                    {editingCommentId === c._id ? (
                      <form onSubmit={(e) => handleSaveComment(e, c._id)}>
                        <input
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value.slice(0, 280))}
                          maxLength={280}
                          aria-label="Edit reply"
                          className="w-full bg-muted rounded-full px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
                        />
                        <MediaPicker
                          media={commentDraftMedia}
                          onChange={setCommentDraftMedia}
                          showPhotoVideo={false}
                        />
                        <AttachmentPicker
                          media={commentDraftMedia}
                          onChange={setCommentDraftMedia}
                        />
                        <MediaAttachment media={commentDraftMedia} />
                        {commentError && <p role="alert" className="text-accent text-xs mt-1">{commentError}</p>}
                        <div className="flex justify-end gap-3 mt-1">
                          <button
                            type="button"
                            onClick={() => setEditingCommentId(null)}
                            className="text-xs text-subtext hover:text-ink"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={(!commentDraft.trim() && !commentDraftMedia) || savingComment}
                            className="text-xs font-semibold text-brand disabled:opacity-40"
                          >
                            {savingComment
                              ? commentUploadProgress ? `Uploading ${commentUploadProgress}%` : "Saving..."
                              : "Save"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 bg-muted rounded-2xl px-3 py-1.5 break-words">
                          <span className="font-semibold text-ink mr-1">{c.user?.username}</span>
                          {c.text && <span className="text-ink">{c.text}</span>}
                          <MediaAttachment media={c.media} />
                          {c.createdAt && (
                            <time
                              dateTime={c.createdAt}
                              title={formatTime(c.createdAt)}
                              className="mt-1 block break-words text-xs text-subtext"
                            >
                              Posted {new Date(c.createdAt).toLocaleString()}
                            </time>
                          )}
                        </div>
                        {user && (c.user?._id === user.id || c.user?.id === user.id) && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setCommentDraft(c.text);
                                setCommentDraftMedia(c.media || null);
                                setCommentError("");
                                setEditingCommentId(c._id);
                              }}
                              className="text-xs text-subtext hover:text-brand"
                              aria-label="Edit reply"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(c._id)}
                              disabled={deletingCommentId === c._id}
                              className="text-xs text-subtext hover:text-accent disabled:opacity-50"
                              aria-label="Delete reply"
                            >
                              {deletingCommentId === c._id ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {deleteCommentError && (
                <p role="alert" className="text-accent text-sm">{deleteCommentError}</p>
              )}

              {user && (
                <form onSubmit={handleAddComment} className="mt-2">
                  <div className="flex gap-2">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value.slice(0, 280))}
                      placeholder="Write a reply..."
                      className="min-w-0 flex-1 bg-muted rounded-full px-4 py-1.5 text-sm text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    <button
                      type="submit"
                      disabled={sendingComment || (!commentText.trim() && !commentMedia)}
                      className="text-sm font-semibold text-brand disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {sendingComment
                        ? commentUploadProgress ? `Uploading ${commentUploadProgress}%` : "Sending..."
                        : "Send"}
                    </button>
                  </div>
                  <MediaPicker media={commentMedia} onChange={setCommentMedia} />
                  <ReplyAttachmentPicker media={commentMedia} onChange={setCommentMedia} />
                  <MediaAttachment media={commentMedia} />
                  {newCommentError && (
                    <p role="alert" className="text-accent text-sm mt-2">{newCommentError}</p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
