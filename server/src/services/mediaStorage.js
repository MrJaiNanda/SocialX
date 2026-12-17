import { v2 as cloudinary } from "cloudinary";

const getCloudinary = () => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    const error = new Error("Cloudinary is not configured. Set the CLOUDINARY environment variables.");
    error.status = 503;
    throw error;
  }

  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
  return cloudinary;
};

export const uploadMediaBuffer = (buffer, { folder, resourceType }) => {
  const client = getCloudinary();
  return new Promise((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }
        const url = resourceType === "image"
          ? result.secure_url.replace("/upload/", "/upload/f_auto,q_auto,w_1280,c_limit/")
          : result.secure_url;
        resolve({
          url,
          publicId: result.public_id,
          resourceType,
        });
      }
    );
    stream.end(buffer);
  });
};

export const deleteMedia = async (media) => {
  if (!media?.publicId || !media?.resourceType) return;
  const client = getCloudinary();
  const result = await client.uploader.destroy(media.publicId, {
    resource_type: media.resourceType,
    invalidate: true,
  });
  if (!["ok", "not found"].includes(result.result)) {
    throw new Error(`Cloudinary did not delete media ${media.publicId}.`);
  }
};

export const deleteMediaAssets = async (mediaItems) => {
  const assets = mediaItems.filter((media) => media?.publicId && media?.resourceType);
  const results = await Promise.allSettled(assets.map(deleteMedia));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error("Could not delete Cloudinary media:", assets[index].publicId, result.reason.message);
    }
  });
};
