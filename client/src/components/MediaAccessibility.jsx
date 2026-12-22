import { useEffect, useId, useState } from "react";
import { isWebVtt } from "../utils/media.js";

export function MediaAccessibilityFields({ media, onChange }) {
  const id = useId();
  const [error, setError] = useState("");
  if (!["photo", "gif", "video", "audio"].includes(media?.type)) return null;
  const update = (fields) => onChange({ ...media, ...fields });
  const loadCaptions = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      if (file.size > 64000) throw new Error();
      const captionsVtt = await file.text();
      if (!isWebVtt(captionsVtt)) throw new Error();
      update({ captionsVtt, captionLanguage: media.captionLanguage || "en" });
    } catch {
      setError("Choose a WebVTT file with timed captions, up to 16,000 characters.");
    }
  };
  const fieldClass = "mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink";
  return (
    <fieldset className="mt-3 space-y-3 rounded-xl border border-border bg-muted p-3">
      <legend className="px-1 text-sm font-semibold text-ink">Media accessibility</legend>
      {media.type !== "audio" && <div>
        <label htmlFor={`${id}-description`} className="text-sm font-medium text-ink">Description (optional)</label>
        <p id={`${id}-description-help`} className="text-xs text-subtext">Describe the important visual details.</p>
        <textarea id={`${id}-description`} aria-describedby={`${id}-description-help`} rows={2} maxLength={300}
          value={media.description || ""} onChange={(event) => update({ description: event.target.value })} className={fieldClass} />
      </div>}
      {["audio", "video"].includes(media.type) && <div>
        <label htmlFor={`${id}-transcript`} className="text-sm font-medium text-ink">Transcript (optional)</label>
        <textarea id={`${id}-transcript`} rows={3} maxLength={4000} value={media.transcript || ""}
          onChange={(event) => update({ transcript: event.target.value })} className={fieldClass} />
      </div>}
      {media.type === "video" && <div className="space-y-2">
        <label htmlFor={`${id}-captions`} className="block text-sm font-medium text-ink">Caption file (WebVTT, optional)</label>
        <input id={`${id}-captions`} type="file" accept=".vtt,text/vtt" onChange={(event) => void loadCaptions(event)}
          className="max-w-full text-sm text-subtext" />
        {media.captionsVtt && <>
          <p role="status" className="text-xs text-subtext">Captions attached.</p>
          <label htmlFor={`${id}-language`} className="block text-sm text-ink">Caption language code</label>
          <input id={`${id}-language`} value={media.captionLanguage || "en"} maxLength={15}
            onChange={(event) => update({ captionLanguage: event.target.value })} className={fieldClass} />
          <button type="button" onClick={() => { update({ captionsVtt: "" }); setError(""); }}
            className="text-sm font-semibold text-brand">Remove captions</button>
        </>}
        {error && <p role="alert" className="text-sm text-accent">{error}</p>}
      </div>}
    </fieldset>
  );
}

export function AccessiblePlayback({ media, src }) {
  const [trackUrl, setTrackUrl] = useState("");
  useEffect(() => {
    if (media.type !== "video" || !isWebVtt(media.captionsVtt)) {
      setTrackUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(new Blob([media.captionsVtt], { type: "text/vtt" }));
    setTrackUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [media.type, media.captionsVtt]);
  return <div className="my-3">
    {media.type === "audio" ? <audio controls preload="metadata" src={src} aria-label="Voice recording" className="max-w-full" /> :
      <video controls playsInline preload="metadata" src={src} aria-label={media.description || "Video attachment"}
        className="max-h-96 max-w-full rounded-xl bg-black">
        {trackUrl && <track kind="captions" src={trackUrl} srcLang={media.captionLanguage || "en"} label="Captions" />}
        Your browser does not support video playback.
      </video>}
    {media.transcript && <details className="mt-2 text-sm text-ink">
      <summary className="cursor-pointer font-semibold text-brand">Read transcript</summary>
      <p className="mt-2 whitespace-pre-wrap">{media.transcript}</p>
    </details>}
  </div>;
}
