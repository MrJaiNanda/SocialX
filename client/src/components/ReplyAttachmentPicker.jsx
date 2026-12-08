import { useEffect, useRef, useState } from "react";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_PHOTO_DATA_LENGTH = 1_600_000;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MAX_RECORDING_MS = 30_000;

const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(blob);
  });

async function preparePhoto(file) {
  if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) {
    throw new Error("Choose an image smaller than 8 MB.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxDimension = 1280;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process this photo.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.68, 0.54]) {
      const value = canvas.toDataURL("image/jpeg", quality);
      if (value.length <= MAX_PHOTO_DATA_LENGTH) return { type: "photo", value };
    }
    throw new Error("This photo is too large to attach. Choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

export default function ReplyAttachmentPicker({ media, onChange }) {
  const fileInput = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const stopTimer = useRef(null);
  const [recording, setRecording] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [error, setError] = useState("");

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
          const value = await readAsDataUrl(audio);
          onChange({ type: "audio", value });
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
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={savingPhoto || recording}
          className="text-sm font-medium text-brand hover:underline disabled:opacity-50"
        >
          {savingPhoto ? "Preparing photo..." : "Add photo"}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={handlePhotoChange}
          className="sr-only"
          aria-label="Choose a reply photo"
        />
        {!recording ? (
          <button
            type="button"
            onClick={startRecording}
            disabled={savingPhoto}
            className="text-sm font-medium text-brand hover:underline disabled:opacity-50"
          >
            Record voice note
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="text-sm font-semibold text-accent hover:underline"
          >
            Stop recording
          </button>
        )}
        {recording && <span role="status" className="text-xs text-accent">Recording (30 sec max)...</span>}
        {media && media.type !== "gif" && media.type !== "sticker" && (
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
