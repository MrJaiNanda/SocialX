import mongoose from "mongoose";
import User from "../models/User.js";
import Post from "../models/Post.js";
import { filterBlockedComments, getVisibilityRestrictions, usersAreBlocked } from "../services/moderation.js";

const validId = (id) => typeof id === "string" && mongoose.isValidObjectId(id);
const collectionView = (collection, postId) => ({
  _id: collection._id,
  name: collection.name,
  count: collection.postIds.length,
  ...(postId ? { containsPost: collection.postIds.some((id) => String(id) === postId) } : {}),
});
const parseName = (value) => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
const failure = (res) => res.status(500).json({ message: "Could not update bookmark collections." });

export const listCollections = async (req, res) => {
  const postId = req.query.postId;
  if (postId && !validId(postId)) return res.status(400).json({ message: "Invalid post ID." });
  try {
    const user = await User.findById(req.userId).select("bookmarkCollections");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ collections: (user.bookmarkCollections || []).map((item) => collectionView(item, postId)) });
  } catch { failure(res); }
};

export const createCollection = async (req, res) => {
  const name = parseName(req.body.name);
  if (!name || name.length > 60) return res.status(400).json({ message: "Enter a collection name of up to 60 characters." });
  try {
    const collection = { _id: new mongoose.Types.ObjectId(), name, nameKey: name.toLowerCase(), postIds: [] };
    const user = await User.findOneAndUpdate({
      _id: req.userId, "bookmarkCollections.nameKey": { $ne: collection.nameKey },
      $expr: { $lt: [{ $size: { $ifNull: ["$bookmarkCollections", []] } }, 50] },
    }, { $push: { bookmarkCollections: collection } }, { new: true, projection: "bookmarkCollections" });
    if (!user) return res.status(409).json({ message: "That name is already used or the 50 collection limit was reached." });
    res.status(201).json({ collection: collectionView(collection) });
  } catch { failure(res); }
};

export const renameCollection = async (req, res) => {
  const { collectionId } = req.params;
  const name = parseName(req.body.name);
  if (!validId(collectionId) || !name || name.length > 60) {
    return res.status(400).json({ message: "Enter a valid collection name of up to 60 characters." });
  }
  try {
    const id = new mongoose.Types.ObjectId(collectionId);
    const user = await User.findOneAndUpdate({
      _id: req.userId, "bookmarkCollections._id": id,
      bookmarkCollections: { $not: { $elemMatch: { _id: { $ne: id }, nameKey: name.toLowerCase() } } },
    }, { $set: { "bookmarkCollections.$[collection].name": name, "bookmarkCollections.$[collection].nameKey": name.toLowerCase() } },
    { new: true, projection: "bookmarkCollections", arrayFilters: [{ "collection._id": id }] });
    if (!user) return res.status(409).json({ message: "Collection not found or name already used." });
    res.json({ collection: collectionView(user.bookmarkCollections.id(id)) });
  } catch { failure(res); }
};

export const deleteCollection = async (req, res) => {
  if (!validId(req.params.collectionId)) return res.status(400).json({ message: "Invalid collection ID." });
  try {
    const result = await User.updateOne({ _id: req.userId, "bookmarkCollections._id": req.params.collectionId },
      { $pull: { bookmarkCollections: { _id: req.params.collectionId } } });
    if (!result.matchedCount) return res.status(404).json({ message: "Collection not found." });
    res.json({ ok: true });
  } catch { failure(res); }
};

export const setCollectionPost = async (req, res) => {
  const { collectionId, postId } = req.params;
  if (!validId(collectionId) || !validId(postId)) return res.status(400).json({ message: "Invalid collection or post ID." });
  try {
    const adding = req.method === "PUT";
    if (adding) {
      const post = await Post.findById(postId).select("author");
      if (!post || await usersAreBlocked(req.userId, post.author)) {
        return res.status(404).json({ message: "Post not found." });
      }
    }
    const update = adding
      ? { $addToSet: { "bookmarkCollections.$.postIds": postId, savedPosts: postId } }
      : { $pull: { "bookmarkCollections.$.postIds": postId } };
    const result = await User.updateOne({ _id: req.userId, "bookmarkCollections._id": collectionId }, update);
    if (!result.matchedCount) return res.status(404).json({ message: "Collection not found." });
    res.json({ containsPost: adding });
  } catch { failure(res); }
};

export const getCollectionPosts = async (req, res) => {
  if (!validId(req.params.collectionId)) return res.status(400).json({ message: "Invalid collection ID." });
  const page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return res.status(400).json({ message: "Invalid page." });
  try {
    const user = await User.findById(req.userId).select("bookmarkCollections");
    const collection = user?.bookmarkCollections.id(req.params.collectionId);
    if (!collection) return res.status(404).json({ message: "Collection not found." });
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const filter = { _id: { $in: collection.postIds }, author: { $nin: restrictions.blockedIds } };
    const [posts, total] = await Promise.all([
      Post.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20)
        .populate("author", "username avatarColor profilePhoto")
        .populate("taggedUsers", "username avatarColor profilePhoto")
        .populate("comments.user", "username avatarColor profilePhoto"),
      Post.countDocuments(filter),
    ]);
    res.json({ posts: filterBlockedComments(posts, restrictions.blockedIds).map((post) => ({ ...post, isBookmarked: true })),
      page, hasMore: page * 20 < total });
  } catch { failure(res); }
};
