import { useId, useState } from "react";
import api from "../api/axios.js";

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

  return null;
}

export default function MediaPicker({ media, onChange }) {
  const inputId = useId();
  const isGifOrSticker = media?.type === "gif" || media?.type === "sticker";
  const [open, setOpen] = useState(false);
  const [gifUrl, setGifUrl] = useState(media?.type === "gif" ? media.value : "");
  const [error, setError] = useState("");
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

  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePicker}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <GifIcon />
          {isGifOrSticker ? "Change GIF" : "Add GIF"}
        </button>
        {isGifOrSticker && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError("");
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
    </div>
  );
}
