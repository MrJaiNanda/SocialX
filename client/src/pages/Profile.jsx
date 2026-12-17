import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "../components/Avatar.jsx";
import PostCard from "../components/PostCard.jsx";
import VerificationBadges from "../components/VerificationBadges.jsx";
import { preparePhoto } from "../utils/media.js";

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
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoUploadProgress, setPhotoUploadProgress] = useState(0);
  const [savingFollow, setSavingFollow] = useState(false);
  const [followError, setFollowError] = useState("");

  const isOwnProfile =
    user && user.username?.toLowerCase() === username?.toLowerCase();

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
            </h1>
            <p className="text-sm text-subtext">@{profile.username}</p>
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
            {user && !isOwnProfile && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleFollow}
                  disabled={savingFollow}
                  className={`min-h-10 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                    profile.isFollowing
                      ? "border border-border bg-surface text-ink hover:border-accent hover:text-accent"
                      : "bg-brand text-white hover:bg-brand-dark"
                  }`}
                >
                  {savingFollow ? "Saving..." : profile.isFollowing ? "Following" : "Follow"}
                </button>
                {profile.canMessage && (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent("socialx-chat-toggle", {
                      detail: { username: profile.username },
                    }))}
                    className="min-h-10 rounded-full border border-brand px-5 text-sm font-semibold text-brand hover:bg-brand-light"
                  >
                    Message
                  </button>
                )}
              </div>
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
