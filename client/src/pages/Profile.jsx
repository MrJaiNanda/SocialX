import { handleTabListKeyDown } from "../utils/accessibility.js";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "../components/Avatar.jsx";
import PostCard from "../components/PostCard.jsx";
import BookmarkCollections from "../components/BookmarkCollections.jsx";
import VerificationBadges from "../components/VerificationBadges.jsx";
import ReportModal from "../components/ReportModal.jsx";
import MessageUserButton from "../components/MessageUserButton.jsx";
import { preparePhoto } from "../utils/media.js";
import BotBadge from "../components/BotBadge.jsx";
import { requireAuthAction } from "../utils/authGate.js";

export default function Profile() {
  const { username } = useParams();
  const { user, setUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [activeTab, setActiveTab] = useState("posts");
  const [savedPage, setSavedPage] = useState(1);
  const [savedHasMore, setSavedHasMore] = useState(false);
  const [loadingSavedPosts, setLoadingSavedPosts] = useState(false);
  const [savedPostsError, setSavedPostsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [savingBio, setSavingBio] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoUploadProgress, setPhotoUploadProgress] = useState(0);
  const [savingFollow, setSavingFollow] = useState(false);
  const [followError, setFollowError] = useState("");
  const [moderationError, setModerationError] = useState("");
  const [moderationAction, setModerationAction] = useState("");
  const [reportAccount, setReportAccount] = useState(false);

  const isOwnProfile =
    user && user.username?.toLowerCase() === username?.toLowerCase();

  useEffect(() => {
    setActiveTab("posts");
    setSavedPosts([]);
    setSavedPage(1);
    setSavedHasMore(false);
  }, [username]);

  useEffect(() => {
    if (!photoPreview) return undefined;
    return () => URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  useEffect(() => {
    setError("");
    setProfile(null);
    setPosts([]);
    setLoading(true);
    api
      .get(`/users/${username}`)
      .then((res) => {
        setProfile(res.data.user);
        setPosts(res.data.posts);
        setBioDraft(res.data.user.bio || "");
      })
      .catch(() => setError("This profile could not be found."))
      .finally(() => setLoading(false));
  }, [username]);

  const handlePostDeleted = (postId) => {
    setPosts((prev) => prev.filter((p) => p._id !== postId));
    setSavedPosts((prev) => prev.filter((p) => p._id !== postId));
  };

  const handleBookmarkChanged = (postId, isBookmarked) => {
    if (!isBookmarked) {
      setSavedPosts((current) => current.filter((savedPost) => savedPost._id !== postId));
    }
  };

  const loadSavedPosts = async (page = 1) => {
    setLoadingSavedPosts(true);
    setSavedPostsError("");
    try {
      const { data } = await api.get("/users/me/bookmarks", {
        params: { page, limit: 20 },
      });
      setSavedPosts((current) => page === 1 ? data.posts : [...current, ...data.posts]);
      setSavedPage(data.page);
      setSavedHasMore(data.hasMore);
    } catch (requestError) {
      setSavedPostsError(
        requestError.response?.data?.message || "Could not load your saved posts."
      );
    } finally {
      setLoadingSavedPosts(false);
    }
  };

  const handleSaveBio = async () => {
    setSavingBio(true);
    try {
      const res = await api.patch("/users/me", { bio: bioDraft });
      setUser(res.data.user); // keep navbar/global state in sync
      setProfile((prev) => ({ ...prev, bio: res.data.user.bio }));
      setEditingBio(false);
    } catch {
      alert("Could not save your bio.");
    } finally {
      setSavingBio(false);
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError("");
    let preparedPhoto;
    try {
      preparedPhoto = preparePhoto(file);
    } catch (validationError) {
      setPhotoError(validationError.message);
      return;
    }

    setPhotoPreview(preparedPhoto.previewUrl);
    setSavingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", preparedPhoto.file, file.name);
      const res = await api.post("/users/me/photo", formData, {
        onUploadProgress: ({ loaded, total }) => {
          if (total) setPhotoUploadProgress(Math.round((loaded / total) * 100));
        },
      });
      setUser(res.data.user);
      setProfile((prev) => ({ ...prev, profilePhoto: res.data.user.profilePhoto }));
      setPhotoPreview("");
    } catch (err) {
      setPhotoError(err.response?.data?.message || err.message || "Could not update your photo.");
    } finally {
      setSavingPhoto(false);
      setPhotoUploadProgress(0);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoError("");
    setSavingPhoto(true);
    try {
      const res = await api.delete("/users/me/photo");
      setUser(res.data.user);
      setProfile((prev) => ({ ...prev, profilePhoto: null }));
      setPhotoPreview("");
    } catch (err) {
      setPhotoError(err.response?.data?.message || "Could not remove your photo.");
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleFollow = async () => {
    setSavingFollow(true);
    setFollowError("");
    try {
      const response = profile.isFollowing
        ? await api.delete(`/users/${encodeURIComponent(username)}/follow`)
        : await api.post(`/users/${encodeURIComponent(username)}/follow`);
      setProfile((current) => ({ ...current, ...response.data }));
      const refreshed = await api.get(`/users/${encodeURIComponent(username)}`);
      setProfile(refreshed.data.user);
    } catch (followRequestError) {
      setFollowError(
        followRequestError.response?.data?.message || "Could not update your follow."
      );
    } finally {
      setSavingFollow(false);
    }
  };

  const handleProfileModeration = async (action) => {
    if (!profile?._id || moderationAction) return;
    if (action === "block" && !profile.isBlocked &&
      !window.confirm(`Block @${profile.username}?`)) return;
    setModerationAction(action);
    setModerationError("");
    try {
      const { data } = await api.post(`/users/${profile._id}/${action}`);
      const isBlocked = action === "block" ? data.isBlocked : profile.isBlocked;
      const isMuted = action === "mute" ? data.isMuted : profile.isMuted;
      setProfile((current) => ({
        ...current,
        isBlocked,
        isMuted,
        isFollowing: isBlocked ? false : current.isFollowing,
        canMessage: isBlocked ? false : current.canMessage,
      }));
      if (action === "block") {
        if (isBlocked) {
          setPosts([]);
        } else {
          const refreshed = await api.get(`/users/${encodeURIComponent(username)}`);
          setProfile(refreshed.data.user);
          setPosts(refreshed.data.posts);
        }
      }
    } catch (requestError) {
      setModerationError(
        requestError.response?.data?.message || `Could not ${action} this account.`
      );
    } finally {
      setModerationAction("");
    }
  };

  const handleUserHidden = (userId, action) => {
    if (action !== "block") return;
    setPosts((current) => current.filter((post) => post.author?._id !== userId));
    setSavedPosts((current) => current.filter((post) => post.author?._id !== userId));
  };

  if (loading) return <p className="text-center text-subtext py-10">Loading profile...</p>;
  if (error) return <p className="text-center text-accent py-10">{error}</p>;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="bg-surface border border-border rounded-2xl p-5 mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar username={profile.username} color={profile.avatarColor} profilePhoto={photoPreview || profile.profilePhoto} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-ink">
              <span>{profile.displayName || profile.username}</span>
              <VerificationBadges
                emailVerified={profile.emailVerified}
              />
              <BotBadge isBot={profile.isBot} botLabel={profile.botLabel} />
            </h1>
            <p className="text-sm text-subtext">@{profile.username}</p>
            {profile.isBot && (
              <p className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                Automated account — posts and replies are generated for testing or community updates.
              </p>
            )}
            <p className="text-sm text-subtext">
              Joined {new Date(profile.createdAt).toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <span><strong className="text-ink">{profile.followerCount ?? 0}</strong> <span className="text-subtext">followers</span></span>
              <span><strong className="text-ink">{profile.followingCount ?? 0}</strong> <span className="text-subtext">following</span></span>
            </div>
            {isOwnProfile && (
              <div className="flex items-center gap-3 mt-2">
                <label className="text-sm font-medium text-brand hover:underline cursor-pointer">
                  {savingPhoto
                    ? photoUploadProgress ? `Uploading ${photoUploadProgress}%` : "Uploading..."
                    : profile.profilePhoto ? "Change photo" : "Add profile photo"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    disabled={savingPhoto}
                    className="sr-only"
                  />
                </label>
                {profile.profilePhoto && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={savingPhoto}
                    className="text-sm font-medium text-subtext hover:text-accent disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}
            {user && !isOwnProfile && !profile.isBlocked && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleFollow}
                  disabled={savingFollow}
                  className={`min-h-10 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                    profile.isFollowing
                      ? "border border-border bg-surface text-ink hover:border-accent hover:text-accent"
                      : "bg-brand-fill text-white hover:bg-brand-dark"
                  }`}
                >
                  {savingFollow ? "Saving..." : profile.isFollowing ? "Following" : "Follow"}
                </button>
                {profile.canMessage && (
                  <MessageUserButton username={profile.username} />
                )}
              </div>
            )}
            {!user && !isOwnProfile && (
              <button
                type="button"
                onClick={() => requireAuthAction("follow this account")}
                className="mt-3 min-h-10 rounded-full bg-brand-fill px-5 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                Follow
              </button>
            )}
            {user && !isOwnProfile && (
              <details className="relative mt-3 inline-block">
                <summary className="cursor-pointer list-none rounded-full border border-border px-4 py-2 text-sm font-semibold text-subtext hover:bg-muted">
                  Account options
                </summary>
                <div className="absolute left-0 z-20 mt-1 flex min-w-44 flex-col rounded-xl border border-border bg-surface p-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => void handleProfileModeration("mute")}
                    disabled={Boolean(moderationAction)}
                    className="rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted disabled:opacity-50"
                  >
                    {moderationAction === "mute" ? "Saving..." : profile.isMuted ? "Unmute account" : "Mute account"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleProfileModeration("block")}
                    disabled={Boolean(moderationAction)}
                    className="rounded-lg px-3 py-2 text-left text-sm text-accent hover:bg-muted disabled:opacity-50"
                  >
                    {moderationAction === "block" ? "Saving..." : profile.isBlocked ? "Unblock account" : "Block account"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportAccount(true)}
                    className="rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted"
                  >
                    Report account
                  </button>
                </div>
              </details>
            )}
          </div>
        </div>
        {photoError && <p role="alert" className="text-sm text-accent mt-3">{photoError}</p>}
        {followError && <p role="alert" className="text-sm text-accent mt-3">{followError}</p>}
        {moderationError && <p role="alert" className="text-sm text-accent mt-3">{moderationError}</p>}
        {profile.isBlocked && (
          <p role="status" className="mt-3 text-sm text-subtext">
            You blocked this account. Manage blocked accounts in Settings.
          </p>
        )}

        {editingBio ? (
          <div className="mt-4">
            <textarea
              aria-label="Edit profile bio"
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value.slice(0, 160))}
              rows={2}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleSaveBio}
                disabled={savingBio}
                className="text-sm font-semibold bg-brand-fill text-white px-4 py-1.5 rounded-full hover:bg-brand-dark disabled:opacity-50"
              >
                {savingBio ? "Saving..." : "Save"}
              </button>
              <button
                onClick={() => setEditingBio(false)}
                className="text-sm font-medium text-subtext hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <p className="text-ink">{profile.bio || (isOwnProfile ? "Add a bio to tell people about yourself." : "")}</p>
            {isOwnProfile && (
              <button
                onClick={() => setEditingBio(true)}
                className="text-sm font-medium text-brand hover:underline mt-1"
              >
                Edit bio
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mb-4 flex gap-2 border-b border-border" role="tablist" onKeyDown={handleTabListKeyDown} aria-label="Profile posts">
        <button
          type="button"
          role="tab"
          id="profile-tab-posts" aria-controls="profile-panel" aria-selected={activeTab === "posts"} tabIndex={activeTab === "posts" ? 0 : -1}
          onClick={() => setActiveTab("posts")}
          className={`border-b-2 px-4 py-2 text-sm font-semibold ${
            activeTab === "posts" ? "border-brand text-brand" : "border-transparent text-subtext"
          }`}
        >
          Posts
        </button>
        {isOwnProfile && (
          <button
            type="button"
            role="tab"
            id="profile-tab-saved" aria-controls="profile-panel" aria-selected={activeTab === "saved"} tabIndex={activeTab === "saved" ? 0 : -1}
            onClick={() => {
              setActiveTab("saved");
              if (!savedPosts.length && !loadingSavedPosts) void loadSavedPosts(1);
            }}
            className={`border-b-2 px-4 py-2 text-sm font-semibold ${
              activeTab === "saved" ? "border-brand text-brand" : "border-transparent text-subtext"
            }`}
          >
            Saved
          </button>
        )}
        {isOwnProfile && (
          <button type="button" role="tab" id="profile-tab-collections" aria-controls="profile-panel" aria-selected={activeTab === "collections"} tabIndex={activeTab === "collections" ? 0 : -1}
            onClick={() => setActiveTab("collections")}
            className={`border-b-2 px-4 py-2 text-sm font-semibold ${activeTab === "collections" ? "border-brand text-brand" : "border-transparent text-subtext"}`}>
            Collections
          </button>
        )}
      </div>

      <section id="profile-panel" role="tabpanel" aria-labelledby={`profile-tab-${activeTab}`}>
      {activeTab === "collections" && isOwnProfile ? <BookmarkCollections /> : activeTab === "posts" ? (
        posts.length === 0 ? (
          <p className="text-center text-subtext py-10">No posts yet.</p>
        ) : posts.map((post) => (
          <PostCard key={post._id} post={post} onPostDeleted={handlePostDeleted} onBookmarkChanged={handleBookmarkChanged} onUserHidden={handleUserHidden} />
        ))
      ) : (
        <>
          {loadingSavedPosts && savedPosts.length === 0 && (
            <p className="py-10 text-center text-subtext">Loading saved posts...</p>
          )}
          {savedPostsError && <p role="alert" className="py-4 text-center text-accent">{savedPostsError}</p>}
          {!loadingSavedPosts && !savedPostsError && savedPosts.length === 0 && (
            <p className="py-10 text-center text-subtext">You haven’t saved any posts yet.</p>
          )}
          {savedPosts.map((post) => (
            <PostCard key={post._id} post={post} onPostDeleted={handlePostDeleted} onBookmarkChanged={handleBookmarkChanged} onUserHidden={handleUserHidden} />
          ))}
          {savedHasMore && (
            <button
              type="button"
              onClick={() => void loadSavedPosts(savedPage + 1)}
              disabled={loadingSavedPosts}
              className="mx-auto mb-6 block rounded-full border border-border px-5 py-2 text-sm font-semibold text-brand disabled:opacity-50"
            >
              {loadingSavedPosts ? "Loading..." : "Load more saved posts"}
            </button>
          )}
          {loadingSavedPosts && savedPosts.length > 0 && (
            <p role="status" className="pb-4 text-center text-sm text-subtext">Loading more saved posts...</p>
          )}
        </>
      )}
      </section>
      {reportAccount && (
        <ReportModal
          targetType="user"
          targetId={profile._id}
          onClose={() => setReportAccount(false)}
        />
      )}
    </div>
  );
}
