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
    };
  }
  return { type: media.type, value: media.value };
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
