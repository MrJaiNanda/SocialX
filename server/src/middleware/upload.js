import multer from "multer";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", { type: "photo", resourceType: "image", maxBytes: 8 * 1024 * 1024 }],
  ["image/png", { type: "photo", resourceType: "image", maxBytes: 8 * 1024 * 1024 }],
  ["image/webp", { type: "photo", resourceType: "image", maxBytes: 8 * 1024 * 1024 }],
  ["video/mp4", { type: "video", resourceType: "video", maxBytes: 3 * 1024 * 1024 }],
  ["video/webm", { type: "video", resourceType: "video", maxBytes: 3 * 1024 * 1024 }],
  ["video/quicktime", { type: "video", resourceType: "video", maxBytes: 3 * 1024 * 1024 }],
  ["audio/webm", { type: "audio", resourceType: "video", maxBytes: 2 * 1024 * 1024 }],
  ["audio/ogg", { type: "audio", resourceType: "video", maxBytes: 2 * 1024 * 1024 }],
  ["audio/mp4", { type: "audio", resourceType: "video", maxBytes: 2 * 1024 * 1024 }],
  ["audio/mpeg", { type: "audio", resourceType: "video", maxBytes: 2 * 1024 * 1024 }],
  ["application/pdf", { type: "document", resourceType: "raw", maxBytes: MAX_FILE_BYTES }],
]);

export const getUploadDetails = (file) => {
  const details = allowedTypes.get(file?.mimetype);
  if (!details || !Buffer.isBuffer(file.buffer) || file.size > details.maxBytes) return null;
  return details;
};

export const hasSupportedSignature = (file) => {
  const buffer = file.buffer;
  const startsWith = (...bytes) => bytes.every((byte, index) => buffer[index] === byte);
  switch (file.mimetype) {
    case "image/jpeg":
      return startsWith(0xff, 0xd8, 0xff);
    case "image/png":
      return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp":
      return buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP";
    case "video/mp4":
    case "video/quicktime":
    case "audio/mp4":
      return buffer.toString("ascii", 4, 8) === "ftyp";
    case "video/webm":
    case "audio/webm":
      return startsWith(0x1a, 0x45, 0xdf, 0xa3);
    case "audio/ogg":
      return buffer.toString("ascii", 0, 4) === "OggS";
    case "audio/mpeg":
      return buffer.toString("ascii", 0, 3) === "ID3" ||
        (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
    case "application/pdf":
      return buffer.toString("ascii", 0, 5) === "%PDF-";
    default:
      return false;
  }
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
    fields: 8,
    parts: 10,
    fieldSize: 64 * 1024,
  },
  fileFilter(_req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new Error("Unsupported attachment type. Choose an image, video, audio file, or PDF."));
      return;
    }
    callback(null, true);
  },
});

export const uploadMedia = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (!error) {
      if (req.file) {
        if (!hasSupportedSignature(req.file)) {
          return res.status(400).json({ message: "The attachment content does not match its file type." });
        }
        const details = allowedTypes.get(req.file.mimetype);
        if (req.file.size > details.maxBytes) {
          const limits = {
            photo: "Photos must be 8 MB or smaller.",
            video: "Videos must be 3 MB or smaller.",
            audio: "Voice notes must be 2 MB or smaller.",
            document: "PDF documents must be 10 MB or smaller.",
          };
          return res.status(413).json({ message: limits[details.type] });
        }
      }
      return next();
    }
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Attachments must be 10 MB or smaller." });
    }
    return res.status(400).json({ message: error.message || "The attachment could not be uploaded." });
  });
};
