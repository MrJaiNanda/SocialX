import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "../components/Avatar.jsx";
import PostCard from "../components/PostCard.jsx";

export default function Profile() {
  const { username } = useParams();
  const { user, setUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [savingBio, setSavingBio] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [savingFollow, setSavingFollow] = useState(false);
  const [followError, setFollowError] = useState("");
  const [topicsDraft, setTopicsDraft] = useState("");
  const [savingTopics, setSavingTopics] = useState(false);
  const [topicsError, setTopicsError] = useState("");

  const isOwnProfile = user && user.username === username;

  useEffect(() => {
    setLoading(true);
    api
      .get(`/users/${username}`)
      .then((res) => {
        setProfile(res.data.user);
        setPosts(res.data.posts);
        setBioDraft(res.data.user.bio || "");
        setTopicsDraft((res.data.user.interests || []).join("\n"));
      })
      .catch(() => setError("This profile could not be found."))
      .finally(() => setLoading(false));
  }, [username]);

  const handlePostDeleted = (postId) => {
    setPosts((prev) => prev.filter((p) => p._id !== postId));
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

  const handleSaveTopics = async () => {
    const interests = topicsDraft
      .split(/[\n,]/)
      .map((topic) => topic.trim())
      .filter(Boolean);
    if (interests.length > 10 || interests.some((topic) => topic.length > 40)) {
      setTopicsError("Add up to 10 topics, each 40 characters or fewer.");
      return;
    }

    setSavingTopics(true);
    setTopicsError("");
    try {
      const res = await api.patch("/users/me", { interests });
      setUser(res.data.user);
      setProfile((current) => ({ ...current, interests: res.data.user.interests }));
      setTopicsDraft(res.data.user.interests.join("\n"));
    } catch (topicsRequestError) {
      setTopicsError(
        topicsRequestError.response?.data?.message || "Could not save your topics."
      );
    } finally {
      setSavingTopics(false);
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError("");
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
      setPhotoError("Choose an image file smaller than 8 MB.");
      return;
    }

    setSavingPhoto(true);
    try {
      const bitmap = await createImageBitmap(file);
      const maxDimension = 512;
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not process this image.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();

      const profilePhoto = canvas.toDataURL("image/jpeg", 0.85);
      if (profilePhoto.length > 2_000_000) {
        throw new Error("This image could not be reduced enough. Try another photo.");
      }

      const res = await api.patch("/users/me", { profilePhoto });
      setUser(res.data.user);
      setProfile((prev) => ({ ...prev, profilePhoto: res.data.user.profilePhoto }));
    } catch (err) {
      setPhotoError(err.response?.data?.message || err.message || "Could not update your photo.");
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoError("");
    setSavingPhoto(true);
    try {
      const res = await api.patch("/users/me", { profilePhoto: null });
      setUser(res.data.user);
      setProfile((prev) => ({ ...prev, profilePhoto: null }));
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
    } catch (followRequestError) {
      setFollowError(
        followRequestError.response?.data?.message || "Could not update your follow."
      );
    } finally {
      setSavingFollow(false);
    }
  };

  if (loading) return <p className="text-center text-subtext py-10">Loading profile...</p>;
  if (error) return <p className="text-center text-accent py-10">{error}</p>;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="bg-surface border border-border rounded-2xl p-5 mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar username={profile.username} color={profile.avatarColor} profilePhoto={profile.profilePhoto} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold text-ink">{profile.username}</h1>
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
                  {savingPhoto ? "Saving..." : profile.profilePhoto ? "Change photo" : "Add profile photo"}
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
            {user && !isOwnProfile && (
              <button
                type="button"
                onClick={handleFollow}
                disabled={savingFollow}
                className={`mt-3 min-h-10 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                  profile.isFollowing
                    ? "border border-border bg-surface text-ink hover:border-accent hover:text-accent"
                    : "bg-brand text-white hover:bg-brand-dark"
                }`}
              >
                {savingFollow ? "Saving..." : profile.isFollowing ? "Following" : "Follow"}
              </button>
            )}
          </div>
        </div>
        {photoError && <p role="alert" className="text-sm text-accent mt-3">{photoError}</p>}
        {followError && <p role="alert" className="text-sm text-accent mt-3">{followError}</p>}

        {editingBio ? (
          <div className="mt-4">
            <textarea
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value.slice(0, 160))}
              rows={2}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleSaveBio}
                disabled={savingBio}
                className="text-sm font-semibold bg-brand text-white px-4 py-1.5 rounded-full hover:bg-brand-dark disabled:opacity-50"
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
        {isOwnProfile && (
          <section className="mt-5 border-t border-border pt-4">
            <h2 className="text-sm font-semibold text-ink">Topics for your feed</h2>
            <p className="mt-1 text-sm text-subtext">
              Add topics you care about, one per line. SocialX also learns topic signals from your posts and posts by accounts you follow.
            </p>
            <textarea
              value={topicsDraft}
              onChange={(event) => {
                setTopicsDraft(event.target.value);
                setTopicsError("");
              }}
              rows={3}
              maxLength={500}
              placeholder={"Technology\nTravel\nCooking"}
              aria-label="Your feed topics"
              className="mt-3 w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-xs text-subtext">Up to 10 topics, 40 characters each</span>
              <button
                type="button"
                onClick={handleSaveTopics}
                disabled={savingTopics}
                className="min-h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {savingTopics ? "Saving..." : "Save topics"}
              </button>
            </div>
            {topicsError && <p role="alert" className="mt-2 text-sm text-accent">{topicsError}</p>}
          </section>
        )}
      </div>

      <h2 className="text-sm font-semibold text-subtext uppercase tracking-wide mb-3">Posts</h2>

      {posts.length === 0 && (
        <p className="text-center text-subtext py-10">No posts yet.</p>
      )}

      {posts.map((post) => (
        <PostCard key={post._id} post={post} onPostDeleted={handlePostDeleted} />
      ))}
    </div>
  );
}
