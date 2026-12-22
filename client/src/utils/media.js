export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 3 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const isWebVtt = (value) => typeof value === "string" && value.length <= 16000 &&
  /^\uFEFF?WEBVTT(?:[ \t].*)?(?:\r?\n)/.test(value) &&
  /\d{2}:\d{2}(?::\d{2})?\.\d{3}\s+-->\s+\d{2}:\d{2}(?::\d{2})?\.\d{3}/.test(value);

const makeMediaDraft = (file, type) => {
  const previewUrl = URL.createObjectURL(file);
  return { type, value: previewUrl, previewUrl, file, isLocal: true };
};

export function preparePhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size === 0 || file.size > MAX_PHOTO_BYTES) {
    throw new Error("Choose an image smaller than 8 MB.");
  }
  return makeMediaDraft(file, "photo");
}

export function prepareVideo(file) {
  const supportedTypes = ["video/mp4", "video/webm", "video/quicktime"];
  if (!supportedTypes.includes(file.type)) {
    throw new Error("Choose an MP4, WebM, or MOV video.");
  }
  if (file.size === 0 || file.size > MAX_VIDEO_BYTES) {
    throw new Error("Videos must be 3 MB or smaller.");
  }
  return makeMediaDraft(file, "video");
}

export function prepareAudio(blob) {
  const mimeType = blob.type.split(";")[0].toLowerCase();
  if (!["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg"].includes(mimeType)) {
    throw new Error("This browser produced an unsupported voice-note format.");
  }
  if (blob.size === 0 || blob.size > MAX_AUDIO_BYTES) {
    throw new Error("Voice notes must be 2 MB or smaller.");
  }
  const extension = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
  }[mimeType];
  const file = new File([blob], `voice-note.${extension}`, { type: mimeType });
  return makeMediaDraft(file, "audio");
}

export function prepareDocument(file) {
  if (file.type !== "application/pdf") {
    throw new Error("Only PDF documents are supported.");
  }
  if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
    throw new Error("PDF documents must be 10 MB or smaller.");
  }
  return makeMediaDraft(file, "document");
}

export function createMediaFormData(text, media, { preserveLegacyMedia = false } = {}) {
  const formData = new FormData();
  formData.append("text", text);
  if (media?.isLocal && media.file) {
    formData.append("mediaType", media.type);
    formData.append("mediaAccessibility", JSON.stringify({ description: media.description,
      transcript: media.transcript, captionsVtt: media.captionsVtt, captionLanguage: media.captionLanguage }));
    formData.append("file", media.file, media.file.name || `socialx-${media.type}`);
  } else if (media?.value?.startsWith("data:")) {
    if (!preserveLegacyMedia) {
      throw new Error("This legacy attachment can stay on its existing post but cannot be uploaded again.");
    }
    formData.append("mediaAccessibility", JSON.stringify({ description: media.description,
      transcript: media.transcript, captionsVtt: media.captionsVtt, captionLanguage: media.captionLanguage }));
  } else {
    formData.append("media", media ? JSON.stringify(media) : "null");
  }
  return formData;
}

export const mediaUrl = (media) => media?.url || media?.value || "";
