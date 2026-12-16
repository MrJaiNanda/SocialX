export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_PHOTO_DATA_LENGTH = 1_600_000;
export const MAX_VIDEO_BYTES = 3 * 1024 * 1024;
export const MAX_VIDEO_DATA_LENGTH = 4_200_000;

export const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(blob);
  });

export async function preparePhoto(file) {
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

export async function prepareVideo(file) {
  const supportedTypes = ["video/mp4", "video/webm", "video/quicktime"];
  if (!supportedTypes.includes(file.type)) {
    throw new Error("Choose an MP4, WebM, or MOV video.");
  }
  if (file.size === 0) {
    throw new Error("The selected video is empty.");
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Videos must be 3 MB or smaller.");
  }

  const value = await readAsDataUrl(file);
  if (typeof value !== "string" || value.length > MAX_VIDEO_DATA_LENGTH) {
    throw new Error("This video is too large to attach. Choose a shorter video.");
  }
  return { type: "video", value };
}
