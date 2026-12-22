const isCloudMedia = (media) =>
  media &&
  typeof media === "object" &&
  typeof media.url === "string" &&
  media.url.startsWith("https://") &&
  typeof media.publicId === "string" &&
  ["image", "video", "raw"].includes(media.resourceType) &&
  ({
    photo: "image",
    video: "video",
    audio: "video",
    document: "raw",
  }[media.type] === media.resourceType);

export const parseMediaPayload = (media) => {
  if (media === undefined) return undefined;
  if (media === null || media === "null") return null;
  if (typeof media !== "string") return media;
  try {
    return JSON.parse(media);
  } catch {
    return false;
  }
};

export const isWebVtt = (value) => typeof value === "string" && value.length <= 16000 &&
  /^\uFEFF?WEBVTT(?:[ \t].*)?(?:\r?\n)/.test(value) &&
  /\d{2}:\d{2}(?::\d{2})?\.\d{3}\s+-->\s+\d{2}:\d{2}(?::\d{2})?\.\d{3}/.test(value);

export const mediaAccessibility = (media) => {
  const result = {};
  if (["photo", "gif", "video"].includes(media?.type) && typeof media.description === "string") {
    result.description = media.description.trim().slice(0, 300);
  }
  if (["audio", "video"].includes(media?.type) && typeof media.transcript === "string") {
    result.transcript = media.transcript.trim().slice(0, 4000);
  }
  if (media?.type === "video" && typeof media.captionsVtt === "string") {
    result.captionsVtt = isWebVtt(media.captionsVtt) ? media.captionsVtt : "";
    result.captionLanguage = typeof media.captionLanguage === "string" && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(media.captionLanguage)
      ? media.captionLanguage.slice(0, 35) : "en";
  }
  return result;
};

export const isValidMedia = (media, { allowLegacy = false } = {}) => {
  if (media === null || media === undefined) return true;
  if (!media || typeof media !== "object" || Array.isArray(media)) return false;
  if (!["gif", "sticker", "photo", "audio", "video", "document"].includes(media.type)) return false;
  if (media.type === "sticker") return typeof media.value === "string" && media.value.length <= 16;
  if (media.type === "gif") {
    if (typeof media.value !== "string" || media.value.length > 2000) return false;
    try {
      return new URL(media.value).protocol === "https:";
    } catch {
      return false;
    }
  }
  if (isCloudMedia(media)) return true;
  if (!allowLegacy || typeof media.value !== "string" || media.value.length > 4_200_000) return false;
  const patterns = {
    photo: /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i,
    audio: /^data:audio\/(?:webm|ogg|mp4|mpeg);base64,[A-Za-z0-9+/]+={0,2}$/i,
    video: /^data:video\/(?:mp4|webm|quicktime);base64,[A-Za-z0-9+/]+={0,2}$/i,
  };
  return Boolean(patterns[media.type]?.test(media.value));
};

export const cleanMedia = (media) => {
  if (!media) return null;
  if (media.url) {
    return {
      type: media.type,
      url: media.url,
      publicId: media.publicId,
      resourceType: media.resourceType,
      ...mediaAccessibility(media),
    };
  }
  return { type: media.type, value: media.value, ...mediaAccessibility(media) };
};

export const isSameLegacyMedia = (submitted, existing) =>
  Boolean(
    submitted &&
    existing &&
    submitted.type === existing.type &&
    typeof existing.value === "string" &&
    submitted.value === existing.value
  );

export const isSameCloudMedia = (submitted, existing) =>
  Boolean(
    submitted &&
    existing &&
    submitted.type === existing.type &&
    submitted.url === existing.url &&
    submitted.publicId === existing.publicId &&
    submitted.resourceType === existing.resourceType
  );
