import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "./Avatar.jsx";
import MediaPicker, { MediaAttachment } from "./MediaPicker.jsx";
import AttachmentPicker from "./AttachmentPicker.jsx";
import ReportModal from "./ReportModal.jsx";
import { createMediaFormData } from "../utils/media.js";
import parseRichText from "../utils/parseRichText.jsx";
import SharePost from "./SharePost.jsx";
import CollectionPicker, { announceCollectionChange } from "./CollectionPicker.jsx";
import { MentionTextarea, TagPeoplePicker, TaggedPeople } from "./PeopleTags.jsx";
import BotBadge from "./BotBadge.jsx";
import { requireAuthAction } from "../utils/authGate.js";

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

export default function PostCard({ post, onPostDeleted, onBookmarkChanged, onUserHidden }) {
  const { user } = useAuth();
  const [likes, setLikes] = useState(post.likes || []);
  const [isBookmarked, setIsBookmarked] = useState(Boolean(post.isBookmarked));
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [bookmarkError, setBookmarkError] = useState("");
  const [showCollections, setShowCollections] = useState(false);
  const [comments, setComments] = useState(post.comments || []);
  const [postText, setPostText] = useState(post.text);
  const [postMedia, setPostMedia] = useState(post.media || null);
  const [postEdited, setPostEdited] = useState(Boolean(post.isEdited));
  const [postEditedAt, setPostEditedAt] = useState(post.editedAt || null);
  const [mutedByViewer, setMutedByViewer] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [sharing, setSharing] = useState(false);
  const commentInput = useRef(null);
  const [commentText, setCommentText] = useState("");
  const [commentMedia, setCommentMedia] = useState(null);
  const [newCommentError, setNewCommentError] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [commentUploadProgress, setCommentUploadProgress] = useState(0);
  const [editingPost, setEditingPost] = useState(false);
  const [postDraft, setPostDraft] = useState(post.text);
  const [postDraftMedia, setPostDraftMedia] = useState(post.media || null);
  const [taggedPeople, setTaggedPeople] = useState(post.taggedUsers || []);
  const [draftTaggedPeople, setDraftTaggedPeople] = useState([]);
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
  const [reportTarget, setReportTarget] = useState(null);
  const [moderationError, setModerationError] = useState("");
  const [moderationAction, setModerationAction] = useState("");
  const [hiddenByModeration, setHiddenByModeration] = useState(false);
  const [pressFocused, setPressFocused] = useState(false);
  const pressTimer = useRef(null);

  useEffect(() => setLikes(post.likes || []), [post.likes]);
  useEffect(() => setIsBookmarked(Boolean(post.isBookmarked)), [post.isBookmarked]);
  useEffect(() => setComments(post.comments || []), [post.comments]);
  useEffect(() => {
    setPostEdited(Boolean(post.isEdited));
    setPostEditedAt(post.editedAt || null);
  }, [post.isEdited, post.editedAt]);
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
      const payload = createMediaFormData(postDraft, postDraftMedia, { preserveLegacyMedia: true });
      payload.append("taggedUsers", JSON.stringify(draftTaggedPeople.map((person) => person._id)));
      const res = await api.patch(
        `/posts/${post._id}`,
        payload,
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setPostUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setPostText(res.data.post.text);
      setPostMedia(res.data.post.media || null);
      setTaggedPeople(res.data.post.taggedUsers || []);
      setPostEdited(Boolean(res.data.post.isEdited));
      setPostEditedAt(res.data.post.editedAt || null);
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
    if (!user) {
      requireAuthAction("like and react");
      return;
    }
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

  const handleBookmark = async () => {
    if (!user) {
      requireAuthAction("bookmark posts");
      return;
    }
    if (savingBookmark) return;
    const previousValue = isBookmarked;
    const nextValue = !previousValue;
    setBookmarkError("");
    setIsBookmarked(nextValue);
    setSavingBookmark(true);
    try {
      const { data } = await api.post(`/posts/${post._id}/bookmark`);
      setIsBookmarked(data.isBookmarked);
      if (!data.isBookmarked) { setShowCollections(false); announceCollectionChange(); }
      onBookmarkChanged?.(post._id, data.isBookmarked);
    } catch (requestError) {
      setIsBookmarked(previousValue);
      setBookmarkError(
        requestError.response?.data?.message || "Could not update your saved posts."
      );
    } finally {
      setSavingBookmark(false);
    }
  };

  const handleModeration = async (action) => {
    if (!post.author?._id || moderationAction) return;
    if (action === "block" && !window.confirm(`Block @${post.author.username}?`)) return;
    setModerationAction(action);
    setModerationError("");
    try {
      const { data } = await api.post(`/users/${post.author._id}/${action}`);
      if (action === "mute") setMutedByViewer(data.isMuted);
      if (action === "block") setHiddenByModeration(true);
      onUserHidden?.(post.author._id, action);
    } catch (requestError) {
      setModerationError(
        requestError.response?.data?.message || `Could not ${action} this account.`
      );
    } finally {
      setModerationAction("");
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() && !commentMedia) return;
    setNewCommentError("");
    setSendingComment(true);
    try {
      const payload = createMediaFormData(commentText, commentMedia);
      if (replyTo) payload.append("parentId", replyTo._id);
      const res = await api.post(
        `/posts/${post._id}/comments`,
        payload,
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setCommentUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setComments(res.data.comments);
      setCommentText("");
      setCommentMedia(null);
      setReplyTo(null);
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

  if (hiddenByModeration) return null;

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
            <BotBadge isBot={post.author?.isBot} botLabel={post.author?.botLabel} />
            <div className="flex items-center gap-2">
              <span className="text-xs text-subtext">
                {formatTime(post.createdAt)}
                {postEdited && (
                  <span title={postEditedAt ? `Edited ${new Date(postEditedAt).toLocaleString()}` : "Edited"}> · edited</span>
                )}
              </span>
              {user && !isOwnPost && (
                <details className="relative">
                  <summary className="cursor-pointer list-none rounded-full px-2 py-1 text-xs font-semibold text-subtext hover:bg-muted hover:text-ink">
                    More
                  </summary>
                  <div className="absolute right-0 z-20 mt-1 flex min-w-36 flex-col rounded-xl border border-border bg-surface p-1 shadow-lg">
                    <button
                      type="button"
                      onClick={() => void handleModeration("mute")}
                      disabled={Boolean(moderationAction)}
                      className="rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted disabled:opacity-50"
                    >
                      {moderationAction === "mute"
                        ? "Saving..."
                        : mutedByViewer ? "Unmute account" : "Mute account"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModeration("block")}
                      disabled={Boolean(moderationAction)}
                      className="rounded-lg px-3 py-2 text-left text-sm text-accent hover:bg-muted disabled:opacity-50"
                    >
                      {moderationAction === "block" ? "Saving..." : "Block account"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportTarget({ targetType: "post", targetId: post._id })}
                      className="rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted"
                    >
                      Report post
                    </button>
                  </div>
                </details>
              )}
              {isOwnPost && (
                <>
                  <button
                    onClick={() => {
                      setPostDraft(postText);
                      setPostDraftMedia(postMedia);
                      setDraftTaggedPeople(taggedPeople);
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
              <MentionTextarea
                value={postDraft}
                onChange={setPostDraft}
                rows={3}
                maxLength={500}
                aria-label="Edit post text"
                className="w-full resize-y bg-muted rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <TagPeoplePicker people={draftTaggedPeople} onChange={setDraftTaggedPeople}>
                {(tagAction) => <MediaPicker media={postDraftMedia} onChange={setPostDraftMedia} compactActions
                  extraActions={<>{tagAction}<AttachmentPicker media={postDraftMedia} onChange={setPostDraftMedia} voiceOnly /></>} />}
              </TagPeoplePicker>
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
              {postText && <p className="text-ink mt-1 whitespace-pre-wrap break-words">{parseRichText(postText)}</p>}
              <TaggedPeople people={taggedPeople} />
              <MediaAttachment media={postMedia} />
            </>
          )}
          {moderationError && <p role="alert" className="mt-2 text-sm text-accent">{moderationError}</p>}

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
              type="button"
              aria-expanded={showComments}
              aria-controls={`comments-${post._id}`}
              onClick={() => {
                if (!user) {
                  requireAuthAction("comment or reply");
                  return;
                }
                if (showComments) setCommentMedia(null);
                setShowComments(!showComments);
              }}
              className="flex items-center gap-1.5 font-medium text-subtext hover:text-brand transition-colors"
            >
              💬 {comments.length > 0 ? comments.length : "Comment"}
            </button>
            <button type="button" onClick={() => setSharing((value) => !value)}
              aria-expanded={sharing} className="font-medium text-subtext hover:text-brand">Share</button>
            {user && (
              <button
                type="button"
                onClick={handleBookmark}
                disabled={savingBookmark}
                aria-label={isBookmarked ? "Remove saved post" : "Save post"}
                aria-pressed={isBookmarked}
                title={isBookmarked ? "Remove saved post" : "Save post"}
                className={`flex items-center gap-1.5 font-medium transition-colors disabled:opacity-50 ${
                  isBookmarked ? "text-brand" : "text-subtext hover:text-brand"
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill={isBookmarked ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4V4.75Z" />
                </svg>
                {isBookmarked ? "Saved" : "Save"}
              </button>
            )}
            {user && isBookmarked && (
              <button type="button" aria-expanded={showCollections} onClick={() => setShowCollections((value) => !value)}
                className="font-medium text-subtext hover:text-brand">Collections</button>
            )}
          </div>
          {showCollections && <CollectionPicker postId={post._id} onClose={() => setShowCollections(false)} />}
          {bookmarkError && <p role="alert" className="mt-2 text-sm text-accent">{bookmarkError}</p>}
          {sharing && <SharePost postId={post._id} onClose={() => setSharing(false)} />}

          {showComments && (
            <div id={`comments-${post._id}`} className="mt-3 border-t border-border pt-3 space-y-2">
              {orderCommentThreads(comments).map((c) => (
                <div key={c._id} className={`flex gap-2 items-start text-sm ${c.parentId ? "ml-6 border-l border-border pl-3" : ""}`}>
                  <Avatar username={c.user?.username} color={c.user?.avatarColor} profilePhoto={c.user?.profilePhoto} size="sm" />
                  <div className="min-w-0 flex-1">
                    {editingCommentId === c._id ? (
                      <form onSubmit={(e) => handleSaveComment(e, c._id)}>
                        <textarea
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value.slice(0, 280))}
                          maxLength={280}
                          aria-label="Edit reply"
                          rows={2}
                          className="w-full resize-y bg-muted rounded-xl px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
                        />
                        <MediaPicker
                          media={commentDraftMedia}
                          onChange={setCommentDraftMedia}
                          compactActions
                          extraActions={<AttachmentPicker media={commentDraftMedia} onChange={setCommentDraftMedia} voiceOnly />}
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
                          <BotBadge isBot={c.user?.isBot} botLabel={c.user?.botLabel} />
                          {c.text && <span className="text-ink">{parseRichText(c.text)}</span>}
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
                          {c.isEdited && (
                            <span
                              className="mt-1 block text-xs text-subtext"
                              title={c.editedAt ? `Edited ${new Date(c.editedAt).toLocaleString()}` : "Edited"}
                            >
                              (edited)
                            </span>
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
                        {user && c.user?._id !== user.id && c.user?.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => setReportTarget({ targetType: "comment", targetId: c._id })}
                            className="pt-1 text-xs text-subtext hover:text-accent"
                          >
                            Report
                          </button>
                        )}
                        {user && !c.parentId && (
                          <button type="button" onClick={() => {
                            setReplyTo(c);
                            commentInput.current?.focus();
                          }} className="pt-1 text-xs text-subtext hover:text-brand">Reply</button>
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
                  {replyTo && <div className="mb-2 flex items-center gap-2 text-xs text-subtext">
                    <span>Replying to {replyTo.user?.username || "comment"}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="text-brand">Cancel</button>
                  </div>}
                  <div className="flex gap-2">
                    <input
                      ref={commentInput}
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
                  <MediaPicker media={commentMedia} onChange={setCommentMedia} compactActions
                    extraActions={<AttachmentPicker media={commentMedia} onChange={setCommentMedia} voiceOnly />} />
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
      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          onClose={() => setReportTarget(null)}
        />
      )}
    </article>
  );
}

function orderCommentThreads(comments) {
  const roots = comments.filter((comment) => !comment.parentId);
  const rootIds = new Set(roots.map((comment) => String(comment._id)));
  const children = new Map();
  for (const comment of comments) {
    if (!comment.parentId) continue;
    const id = String(comment.parentId);
    if (!children.has(id)) children.set(id, []);
    children.get(id).push(comment);
  }
  return [...roots.flatMap((root) => [root, ...(children.get(String(root._id)) || [])]),
    ...comments.filter((comment) => comment.parentId && !rootIds.has(String(comment.parentId)))];
}
