import mongoose from "mongoose";

export const encodePageCursor = (item) =>
  Buffer.from(JSON.stringify([item.createdAt.toISOString(), String(item._id)])).toString("base64url");

export const decodePageCursor = (value) => {
  if (value === undefined) return null;
  if (typeof value !== "string" || value.length > 200) throw new Error("Invalid cursor");
  try {
    const [date, id] = JSON.parse(Buffer.from(value, "base64url").toString());
    const createdAt = new Date(date);
    if (typeof date !== "string" || Number.isNaN(createdAt.getTime()) || !mongoose.isValidObjectId(id)) {
      throw new Error();
    }
    return { createdAt, id };
  } catch {
    throw new Error("Invalid cursor");
  }
};

export const beforePageCursor = (cursor) => cursor ? {
  $or: [
    { createdAt: { $lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
  ],
} : {};
