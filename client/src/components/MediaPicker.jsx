import { useId, useRef, useState } from "react";
import api from "../api/axios.js";
import { preparePhoto, prepareVideo } from "../utils/media.js";

export const STICKERS = ["😀", "😂", "🥰", "😎", "🤔", "😭", "🎉", "🔥", "❤️", "👍", "🙌", "✨"];

function GifIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M8 9v6m-3-3h6" />
      <path d="M14 9h4v6h-4z" />
    </svg>
  );
}

function PhotoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3z" />
    </svg>
  );
}

export function MediaAttachment({ media }) {
  if (!media) return null;

  if (media.type === "sticker") {
    return (
      <div className="text-6xl leading-none my-3" role="img" aria-label="Sticker">
        {media.value}
      </div>
    );
  }

  if (media.type === "gif") {
    return (
      <div className="relative my-3 inline-block max-w-full">
        <img
          src={media.value}
          alt="GIF"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="max-w-full max-h-64 rounded-xl object-contain"
        />
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-ink/80 px-2 py-1 text-xs font-semibold text-white">
          <GifIcon />
          GIF
        </span>
      </div>
    );
  }

  if (media.type === "photo") {
    return (
      <img
        src={media.value}
        alt="Photo attachment"
        className="my-3 max-h-64 max-w-full rounded-xl object-contain"
      />
    );
  }

  if (media.type === "audio") {
    return <audio controls preload="metadata" src={media.value} className="my-3 max-w-full" />;
  }

  if (media.type === "video") {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        src={media.value}
        className="my-3 max-h-96 max-w-full rounded-xl bg-black"
      >
        Your browser does not support video playback.
      </video>
    );
  }

  return null;
}

export default function MediaPicker({ media, onChange, showPhotoVideo = true }) {
  const inputId = useId();
  const photoInput = useRef(null);
  const videoInput = useRef(null);
  const isGifOrSticker = media?.type === "gif" || media?.type === "sticker";
  const [open, setOpen] = useState(false);
  const [gifUrl, setGifUrl] = useState(media?.type === "gif" ? media.value : "");
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [search, setSearch] = useState("");
  const [gifs, setGifs] = useState([]);
  const [loadingGifs, setLoadingGifs] = useState(false);
  const [galleryError, setGalleryError] = useState("");

  const loadGifs = async (query = "") => {
    setLoadingGifs(true);
    setGalleryError("");
    setGifs([]);
    try {
      const res = await api.get("/gifs", { params: { q: query, limit: 18 } });
      setGifs(res.data.gifs);
    } catch (err) {
      setGalleryError(err.response?.data?.message || "Could not load the GIF gallery.");
    } finally {
      setLoadingGifs(false);
    }
  };

  const togglePicker = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) void loadGifs();
  };

  const addGif = () => {
    try {
      const url = new URL(gifUrl.trim());
      if (url.protocol !== "https:") throw new Error();
      onChange({ type: "gif", value: url.toString() });
      setError("");
      setOpen(false);
    } catch {
      setError("Enter a valid HTTPS GIF image URL.");
    }
  };

  const handleMediaFile = async (event, prepare) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setFileError("");
    setPreparingMedia(true);
    try {
      onChange(await prepare(file));
    } catch (fileProcessingError) {
      setFileError(fileProcessingError.message || "Could not prepare this attachment.");
    } finally {
      setPreparingMedia(false);
    }
  };

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={togglePicker}
          aria-expanded={open}
          aria-label={isGifOrSticker ? "Change GIF or sticker" : "Add GIF"}
          title={isGifOrSticker ? "Change GIF or sticker" : "Add GIF"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand hover:bg-brand/10 focus:outline-none focus:ring-2 focus:ring-brand"
        >
          <GifIcon />
        </button>
        {showPhotoVideo && (
          <>
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={preparingMedia}
              aria-label="Add photo"
              title="Add photo"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand hover:bg-brand/10 focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50"
            >
              <PhotoIcon />
            </button>
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              onChange={(event) => void handleMediaFile(event, preparePhoto)}
              className="sr-only"
              aria-label="Choose a photo"
            />
            <button
              type="button"
              onClick={() => videoInput.current?.click()}
              disabled={preparingMedia}
              aria-label="Add video"
              title="Add video"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand hover:bg-brand/10 focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50"
            >
              <VideoIcon />
            </button>
            <input
              ref={videoInput}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              onChange={(event) => void handleMediaFile(event, prepareVideo)}
              className="sr-only"
              aria-label="Choose a video"
            />
            {preparingMedia && <span role="status" className="text-xs text-subtext">Preparing attachment...</span>}
          </>
        )}
        {media && (showPhotoVideo || isGifOrSticker) && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError("");
              setFileError("");
            }}
            className="text-sm text-subtext hover:text-accent"
          >
            Remove media
          </button>
        )}
      </div>

      {open && (
        <div className="mt-2 rounded-xl border border-border bg-surface p-3">
          <h3 className="text-sm font-semibold text-ink">GIF gallery</h3>
          <p className="mt-1 text-xs text-subtext">Browse trending GIFs or search GIPHY.</p>
          <div className="mt-2 flex gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value.slice(0, 100))}
              placeholder="Search GIFs..."
              aria-label="Search GIFs"
              className="min-w-0 flex-1 rounded-lg border border-border px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <button
              type="button"
              onClick={() => void loadGifs(search.trim())}
              disabled={loadingGifs}
              className="rounded-full bg-brand px-3 py-1 text-sm font-semibold text-white disabled:opacity-40"
            >
              Search
            </button>
          </div>
          {loadingGifs && <p className="mt-2 text-sm text-subtext">Loading GIFs...</p>}
          {galleryError && <p role="alert" className="mt-2 text-sm text-accent">{galleryError}</p>}
          {!loadingGifs && gifs.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {gifs.map((gif) => (
                <button
                  type="button"
                  key={gif.id}
                  onClick={() => {
                    onChange({ type: "gif", value: gif.url });
                    setOpen(false);
                  }}
                  aria-label={`Choose GIF: ${gif.title}`}
                  className="overflow-hidden rounded-lg bg-muted hover:ring-2 hover:ring-brand"
                >
                  <img
                    src={gif.previewUrl}
                    alt={gif.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-20 w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
          {!loadingGifs && !galleryError && gifs.length === 0 && (
            <p className="mt-2 text-sm text-subtext">No GIFs found.</p>
          )}
          <p className="mt-2 text-right text-xs text-subtext">Powered by GIPHY</p>

          <div className="my-4 border-t border-border" />
          <label className="block text-xs font-medium text-subtext" htmlFor={inputId}>
            GIF image URL (HTTPS)
          </label>
          <div className="flex gap-2 mt-1">
            <input
              id={inputId}
              type="url"
              value={gifUrl}
              onChange={(e) => setGifUrl(e.target.value)}
              placeholder="https://.../animation.gif"
              className="min-w-0 flex-1 rounded-lg border border-border px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <button
              type="button"
              onClick={addGif}
              disabled={!gifUrl.trim()}
              className="rounded-full bg-brand px-3 py-1 text-sm font-semibold text-white disabled:opacity-40"
            >
              Add GIF
            </button>
          </div>

          <p className="mt-3 text-xs font-medium text-subtext">Or choose a sticker</p>
          <div className="mt-2 grid grid-cols-6 gap-2">
            {STICKERS.map((sticker) => (
              <button
                type="button"
                key={sticker}
                onClick={() => {
                  onChange({ type: "sticker", value: sticker });
                  setError("");
                  setOpen(false);
                }}
                aria-label={`Choose ${sticker} sticker`}
                className="rounded-lg bg-muted p-2 text-2xl hover:ring-2 hover:ring-brand"
              >
                {sticker}
              </button>
            ))}
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
        </div>
      )}
      {fileError && <p role="alert" className="mt-2 text-sm text-accent">{fileError}</p>}
    </div>
  );
}
