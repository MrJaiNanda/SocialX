import { useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "./Avatar.jsx";
import MediaPicker, { MediaAttachment } from "./MediaPicker.jsx";
import { createMediaFormData } from "../utils/media.js";
import { MentionTextarea, TagPeoplePicker } from "./PeopleTags.jsx";

const MAX_LENGTH = 500;

// The "what's on your mind" box at the top of the feed.
export default function PostForm({ onPostCreated }) {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [media, setMedia] = useState(null);
  const [taggedPeople, setTaggedPeople] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !media) return;

    setSubmitting(true);
    setError("");
    try {
      const payload = createMediaFormData(text, media);
      payload.append("taggedUsers", JSON.stringify(taggedPeople.map((person) => person._id)));
      const res = await api.post("/posts", payload, {
        onUploadProgress: ({ loaded, total }) => {
          if (total) setUploadProgress(Math.round((loaded / total) * 100));
        },
      });
      setText("");
      setMedia(null);
      setTaggedPeople([]);
      onPostCreated(res.data.post);
    } catch (err) {
      setError(err.response?.data?.message || "Could not post that. Try again.");
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-2xl p-4 mb-6">
      <div className="flex gap-3">
        <Avatar username={user?.username} color={user?.avatarColor} profilePhoto={user?.profilePhoto} />
        <MentionTextarea
          value={text}
          onChange={setText}
          maxLength={MAX_LENGTH}
          placeholder="What's happening?"
          rows={3}
          className="w-full resize-none bg-transparent text-ink placeholder:text-subtext focus:outline-none text-base"
        />
      </div>
      <TagPeoplePicker people={taggedPeople} onChange={setTaggedPeople}>
        {(tagAction) => <MediaPicker media={media} onChange={setMedia} compactActions extraActions={tagAction}
          trailingAction={<button type="submit" disabled={(!text.trim() && !media) || submitting}
            className="shrink-0 rounded-full bg-brand-fill px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40">
            {submitting ? uploadProgress ? `Uploading ${uploadProgress}%` : "Posting..." : "Post"}
          </button>} />}
      </TagPeoplePicker>
      <MediaAttachment media={media} />

      {error && <p role="alert" className="text-accent text-sm mt-2">{error}</p>}

      <div className="mt-2">
        <span className="text-xs text-subtext">
          {text.length}/{MAX_LENGTH}
        </span>
      </div>
    </form>
  );
}
