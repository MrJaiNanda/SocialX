import { useEffect, useRef, useState } from "react";
import { prepareAudio, preparePhoto, prepareVideo } from "../utils/media.js";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MAX_RECORDING_MS = 30_000;

function PhotoIcon() {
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
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  );
}

function MicrophoneIcon() {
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
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3z" />
    </svg>
  );
}

export default function AttachmentPicker({ media, onChange, voiceOnly = false }) {
  const fileInput = useRef(null);
  const videoInput = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const stopTimer = useRef(null);
  const [recording, setRecording] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingVideo, setSavingVideo] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (voiceOnly || !media?.previewUrl) return undefined;
    return () => URL.revokeObjectURL(media.previewUrl);
  }, [media?.previewUrl, voiceOnly]);

  useEffect(() => () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    setSavingPhoto(true);
    try {
      onChange(await preparePhoto(file));
    } catch (err) {
      setError(err.message || "Could not process this photo.");
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleVideoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    setSavingVideo(true);
    try {
      onChange(await prepareVideo(file));
    } catch (err) {
      setError(err.message || "Could not process this video.");
    } finally {
      setSavingVideo(false);
    }
  };

  const stopRecording = () => {
    if (stopTimer.current) {
      clearTimeout(stopTimer.current);
      stopTimer.current = null;
    }
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const startRecording = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported in this browser.");
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const currentRecorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorder.current = currentRecorder;
      chunks.current = [];

      currentRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      currentRecorder.onerror = () => setError("Recording failed. Please try again.");
      currentRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const mimeType = (currentRecorder.mimeType || chunks.current[0]?.type || "audio/webm")
          .split(";")[0]
          .toLowerCase();
        const audio = new Blob(chunks.current, { type: mimeType });
        chunks.current = [];
        if (!["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg"].includes(mimeType)) {
          setError("This browser produced an unsupported voice-note format.");
          return;
        }
        if (audio.size === 0) {
          setError("No audio was recorded. Please try again.");
          return;
        }
        if (audio.size > MAX_AUDIO_BYTES) {
          setError("Voice notes must be 2 MB or smaller. Try a shorter recording.");
          return;
        }
        try {
          onChange(prepareAudio(audio));
        } catch (err) {
          setError(err.message || "Could not prepare the voice note.");
        }
      };

      currentRecorder.start();
      setRecording(true);
      stopTimer.current = setTimeout(stopRecording, MAX_RECORDING_MS);
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(err.name === "NotAllowedError"
        ? "Allow microphone access to record a voice note."
        : "Could not start recording. Check your microphone and try again.");
    }
  };

  return (
    <div className={voiceOnly ? "contents" : "mt-2"}>
      <div className={voiceOnly ? "contents" : "flex flex-wrap items-center gap-3"}>
        {!voiceOnly && <>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={savingPhoto || savingVideo || recording}
          aria-label="Add photo"
          title="Add photo"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand hover:bg-brand/10 focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50"
        >
          <PhotoIcon />
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={handlePhotoChange}
          className="sr-only"
          aria-label="Choose a photo"
        />
        {savingPhoto && <span role="status" className="text-xs text-subtext">Preparing photo...</span>}
        <button
          type="button"
          onClick={() => videoInput.current?.click()}
          disabled={savingPhoto || savingVideo || recording}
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
          onChange={handleVideoChange}
          className="sr-only"
          aria-label="Choose a reply video"
        />
        {savingVideo && <span role="status" className="text-xs text-subtext">Preparing video...</span>}
        </>}
        {!recording ? (
          <button
            type="button"
            onClick={startRecording}
            disabled={savingPhoto || savingVideo}
            aria-label="Record voice note"
            title="Record voice note"
            className={voiceOnly ? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand hover:bg-brand/10 disabled:opacity-50" : "inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline disabled:opacity-50"}
          >
            <MicrophoneIcon />
            {!voiceOnly && "Record voice note"}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            aria-label="Stop recording"
            title="Stop recording"
            className={voiceOnly ? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-accent" : "text-sm font-semibold text-accent hover:underline"}
          >
            {voiceOnly ? <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg> : "Stop recording"}
          </button>
        )}
        {recording && <span role="status" className={voiceOnly ? "sr-only" : "text-xs text-accent"}>Recording (30 sec max)...</span>}
        {!voiceOnly && media && media.type !== "gif" && media.type !== "sticker" && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError("");
            }}
            className="text-sm text-subtext hover:text-accent"
          >
            Remove attachment
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
    </div>
  );
}
