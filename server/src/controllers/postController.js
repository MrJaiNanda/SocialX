import Post from "../models/Post.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import {
  notifyFollowersOfPost,
  notifyUser,
} from "../services/pushNotifications.js";
import { getUploadDetails } from "../middleware/upload.js";
import { deleteMediaAssets, uploadMediaBuffer } from "../services/mediaStorage.js";
import {
  cleanMedia,
  isSameCloudMedia,
  isSameLegacyMedia,
  isValidMedia,
  mediaAccessibility,
  parseMediaPayload,
} from "../services/mediaPayload.js";
import {
  filterBlockedComments,
  getVisibilityRestrictions,
  usersAreBlocked,
} from "../services/moderation.js";
import { extractHashtags, extractMentionedUsernames } from "../services/postText.js";
import { beforePageCursor, decodePageCursor, encodePageCursor } from "../services/pageCursor.js";

// Shared fields to pull in for the post author and comment authors,
// so the client always has an avatar color + username to display.
const AUTHOR_FIELDS = "username avatarColor profilePhoto isBot botLabel";
const STICKERS = new Set(["😀", "😂", "🥰", "😎", "🤔", "😭", "🎉", "🔥", "❤️", "👍", "🙌", "✨"]);
const contentNames = { Post: "Posts", Reply: "Replies" };
const TOPIC_STOP_WORDS = new Set([
  "about", "after", "again", "also", "and", "are", "because", "been", "before",
  "being", "but", "can", "could", "did", "does", "doing", "down", "each",
  "from", "get", "got", "had", "has", "have", "her", "here", "him", "his",
  "how", "into", "its", "just", "like", "made", "make", "more", "most",
  "much", "not", "now", "our", "out", "over", "own", "really", "same",
  "she", "should", "some", "such", "than", "that", "the", "their", "them",
  "then", "there", "these", "they", "this", "those", "through", "time",
  "too", "under", "very", "was", "way", "were", "what", "when", "where",
  "which", "while", "who", "will", "with", "would", "you", "your",
]);

const getTopicTokens = (text) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [])
    .filter((token) => !TOPIC_STOP_WORDS.has(token));

const inferTopics = (posts) => {
  const frequencies = new Map();
  posts.forEach((post) => {
    new Set(getTopicTokens(post.text || "")).forEach((token) => {
      frequencies.set(token, (frequencies.get(token) || 0) + 1);
    });
  });
  return [...frequencies.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)
    .map(([topic]) => topic);
};

const rankByTopicRelevance = (posts, explicitTopics, inferredTopics) => {
  const explicit = explicitTopics.map((topic) => ({
    phrase: topic.toLowerCase().trim(),
    tokens: new Set(getTopicTokens(topic)),
  })).filter((topic) => topic.phrase);
  const inferred = new Set(inferredTopics);
  const postText = (post) => (post.text || "").toLowerCase();
  const scorePost = (post) => {
    const text = postText(post);
    const tokens = new Set(getTopicTokens(text));
    const explicitScore = explicit.reduce((score, topic) => {
      const phraseMatch = text.includes(topic.phrase);
      const tokenMatches = [...topic.tokens].filter((token) => tokens.has(token)).length;
      return score + (phraseMatch ? 5 : tokenMatches ? 3 : 0);
    }, 0);
    const inferredScore = [...inferred].reduce(
      (score, topic) => score + (tokens.has(topic) ? 1 : 0),
      0
    );
    return explicitScore + inferredScore;
  };

  return posts
    .map((post, index) => ({ post, index, score: scorePost(post) }))
    .sort((a, b) =>
      b.score - a.score ||
      new Date(b.post.createdAt).getTime() - new Date(a.post.createdAt).getTime() ||
      a.index - b.index
    )
    .map(({ post }) => post);
};

const validateContent = (text, media, maxLength, label, allowLegacy = false) => {
  if (typeof text !== "string") return `${label} text must be text.`;
  if (text.trim().length > maxLength) {
    return `${contentNames[label]} must be ${maxLength} characters or fewer.`;
  }
  if (media === null || media === undefined) {
    return text.trim() ? null : `${label} text or media is required.`;
  }
  if (!media || typeof media !== "object" || Array.isArray(media)) {
    return "Choose a valid GIF or sticker.";
  }
  if (media.type === "sticker" && !STICKERS.has(media.value)) return "Choose a valid GIF or sticker.";
  if (media.type === "document") return "Documents can only be sent in chat.";
  if (media.type === "photo" && media.url && media.resourceType !== "image") return "Choose a valid photo.";
  if (media.type === "video" && media.url && media.resourceType !== "video") return "Choose a valid video.";
  if (media.type === "audio" && media.url && media.resourceType !== "video") return "Choose a valid voice note.";
  if (media.type === "gif" && typeof media.value === "string" && media.value.length > 2000) {
    return "Enter a valid HTTPS GIF image URL.";
  }
  if (!isValidMedia(media, { allowLegacy })) {
    return media.type === "gif"
      ? "Enter a valid HTTPS GIF image URL."
      : "Choose a valid photo, video, HTTPS GIF image URL, or sticker.";
  }
  return null;
};

const getMediaInput = (req, existing = null) => {
  if (req.file) {
    const details = getUploadDetails(req.file);
    if (!details || (req.body.mediaType && req.body.mediaType !== details.type)) return false;
    return {
      type: details.type,
      url: "https://upload-pending.invalid/media",
      publicId: "upload-pending",
      resourceType: details.resourceType,
      file: req.file,
      folder: "socialx/posts",
      ...mediaAccessibility({ ...parseMediaPayload(req.body.mediaAccessibility), type: details.type }),
    };
  }

  const media = parseMediaPayload(req.body.media);
  if (media === false) return false;
  if (media === undefined) {
    const accessibility = parseMediaPayload(req.body.mediaAccessibility);
    return existing && accessibility ? { ...(existing.toObject?.() || existing),
      ...mediaAccessibility({ ...accessibility, type: existing.type }) } : existing;
  }
  if (isSameLegacyMedia(media, existing) || isSameCloudMedia(media, existing)) {
    return { ...(existing.toObject?.() || existing), ...mediaAccessibility(media) };
  }
  if (media?.url) return false;
  return media;
};

const uploadSubmittedMedia = async (media) => {
  if (!media?.file) return media;
  const uploaded = await uploadMediaBuffer(media.file.buffer, {
    folder: media.folder,
    resourceType: media.resourceType,
  });
  return { type: media.type, ...uploaded, ...mediaAccessibility(media) };
};

const reportMediaError = (res, error, fallbackMessage) =>
  res.status(error.status || 500).json({
    message: [400, 503].includes(error.status) ? error.message : fallbackMessage,
  });

const includeBookmarkState = (posts, savedPostIds = []) => {
  const savedIds = new Set(savedPostIds.map((id) => id.toString()));
  return posts.map((post) => ({
    ...(post.toObject ? post.toObject() : post),
    isBookmarked: savedIds.has(post._id.toString()),
  }));
};

const resolvePostMentions = async (text, authorId) => {
  const usernames = extractMentionedUsernames(text);
  if (!usernames.length) return [];
  return User.find({
    username: { $in: usernames },
    _id: { $ne: authorId },
  }).select("_id username");
};

export const resolveTaggedUsers = async (value, authorId) => {
  let ids;
  try {
    ids = typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    throw Object.assign(new Error("Invalid post tags."), { status: 400 });
  }
  if (!Array.isArray(ids) || ids.length > 10 || ids.some((id) => !mongoose.isValidObjectId(id))) {
    throw Object.assign(new Error("Choose up to 10 valid people to tag."), { status: 400 });
  }
  const unique = [...new Set(ids.map(String))].filter((id) => id !== String(authorId));
  if (!unique.length) return [];
  const restrictions = await getVisibilityRestrictions(authorId);
  const users = await User.find({ _id: { $in: unique, $nin: restrictions?.blockedIds || [] } })
    .select("_id username avatarColor profilePhoto");
  if (users.length !== unique.length) {
    throw Object.assign(new Error("One or more tagged people are unavailable."), { status: 400 });
  }
  return users;
};

const notifyPostMentions = (post, mentionedUsers, actorId, previousMentionIds = []) => {
  const previous = new Set(previousMentionIds.map((id) => id.toString()));
  const notifications = mentionedUsers
    .filter((mentionedUser) =>
      mentionedUser._id.toString() !== actorId &&
      !previous.has(mentionedUser._id.toString())
    )
    .map((mentionedUser) =>
      notifyUser({
        userId: mentionedUser._id,
        actorId,
        postId: post._id,
        title: "You were mentioned",
        body: `${post.author?.username || "Someone"} mentioned you in a post.`,
        url: `#/profile/${encodeURIComponent(post.author?.username || "")}`,
        tag: `mention-${post._id}-${mentionedUser._id}`,
        inAppType: "mention",
      })
    );
  void Promise.all(notifications).catch((error) =>
    console.error("Could not notify mentioned users:", error.message)
  );
};

// GET /api/posts - the main feed, newest posts first
export const getFeed = async (req, res) => {
  try {
    let cursor;
    try {
      cursor = decodePageCursor(req.query.cursor);
    } catch {
      return res.status(400).json({ message: "Invalid feed cursor." });
    }
    const feedType = req.query.feed || "all";
    if (!["all", "following"].includes(feedType)) {
      return res.status(400).json({ message: "Choose the all or following feed." });
    }

    if (!req.userId) {
      if (feedType === "following") {
        return res.status(401).json({ message: "Log in to view your following feed." });
      }
      const tag = typeof req.query.tag === "string" ? req.query.tag.trim() : "";
      if (tag && !/^[\p{L}\p{N}_]{1,50}$/u.test(tag)) {
        return res.status(400).json({ message: "Enter a valid hashtag." });
      }
      const query = {};
      if (tag) {
        query.$or = [
          { hashtags: tag.toLowerCase() },
          { text: new RegExp(`#${tag}(?![\\p{L}\\p{N}_])`, "iu") },
        ];
      }
      if (cursor) query.$and = [beforePageCursor(cursor)];
      const pageSize = 30;
      let posts = await Post.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .limit(pageSize + 1)
        .populate("author", AUTHOR_FIELDS)
        .populate("taggedUsers", AUTHOR_FIELDS)
        .populate("comments.user", AUTHOR_FIELDS);
      if (req.query.includeBots === "false") {
        posts = posts.filter((post) => post.author?.isBot !== true);
      }
      const hasMore = posts.length > pageSize;
      if (hasMore) posts = posts.slice(0, pageSize);
      const nextCursor = hasMore ? encodePageCursor(posts[posts.length - 1]) : null;
      posts = filterBlockedComments(posts, []);
      return res.json({
        posts: posts.map((post) => {
          const value = post.toObject ? post.toObject() : post;
          return { ...value, isBookmarked: false };
        }),
        nextCursor,
      });
    }

    const [user, restrictions] = await Promise.all([
      User.findById(req.userId).select("following interests savedPosts"),
      getVisibilityRestrictions(req.userId),
    ]);
    if (!user) return res.status(404).json({ message: "User not found." });
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const tag = typeof req.query.tag === "string" ? req.query.tag.trim() : "";
    if (tag && !/^[\p{L}\p{N}_]{1,50}$/u.test(tag)) {
      return res.status(400).json({ message: "Enter a valid hashtag." });
    }
    const hiddenIds = restrictions.hiddenIds;
    const authorFilter = { $nin: hiddenIds };
    if (feedType === "following") authorFilter.$in = user.following;
    const query = { author: authorFilter };
    if (tag) {
      query.$or = [
        { hashtags: tag.toLowerCase() },
        { text: new RegExp(`#${tag}(?![\\p{L}\\p{N}_])`, "iu") },
      ];
    }

    if (cursor) query.$and = [beforePageCursor(cursor)];
    const pageSize = 30;
    let posts = await Post.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageSize + 1)
      .populate("author", AUTHOR_FIELDS)
      .populate("taggedUsers", AUTHOR_FIELDS)
      .populate("comments.user", AUTHOR_FIELDS);

    const hasMore = posts.length > pageSize;
    if (hasMore) posts = posts.slice(0, pageSize);
    const nextCursor = hasMore ? encodePageCursor(posts[posts.length - 1]) : null;

    if (feedType === "all" && posts.length > 0 && !tag) {
      const relevantAuthors = [user._id, ...user.following];
      const authoredPosts = await Post.find({
        author: { $in: relevantAuthors, $nin: hiddenIds },
      })
        .select("text")
        .sort({ createdAt: -1 })
        .limit(200);
      const inferredTopics = inferTopics(authoredPosts);
      posts = rankByTopicRelevance(posts, user.interests || [], inferredTopics);
    }

    posts = filterBlockedComments(posts, restrictions.blockedIds);
    res.json({ posts: includeBookmarkState(posts, user.savedPosts), nextCursor });
  } catch (error) {
    res.status(500).json({ message: "Could not load the feed." });
  }
};

// GET /api/posts/search?q=... - find posts by their text
export const searchPosts = async (req, res) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const tag = typeof req.query.tag === "string" ? req.query.tag.trim().replace(/^#/, "") : "";
    if (!query && !tag) return res.json({ posts: [] });
    if (tag && !/^[\p{L}\p{N}_]{1,50}$/u.test(tag)) {
      return res.status(400).json({ message: "Enter a valid hashtag." });
    }
    if (!tag && query.length < 2) {
      return res.status(400).json({ message: "Enter at least 2 characters to search." });
    }

    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "User not found." });
    const filter = { author: { $nin: restrictions.blockedIds } };
    if (tag) {
      filter.$or = [
        { hashtags: tag.toLowerCase() },
        { text: new RegExp(`#${tag}(?![\\p{L}\\p{N}_])`, "iu") },
      ];
    } else {
      const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.text = { $regex: escapedQuery, $options: "i" };
    }
    const foundPosts = await Post.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .populate("author", AUTHOR_FIELDS)
      .populate("taggedUsers", AUTHOR_FIELDS)
      .populate("comments.user", AUTHOR_FIELDS);

    const viewer = await User.findById(req.userId).select("savedPosts");
    const posts = foundPosts;
    const visiblePosts = filterBlockedComments(posts, restrictions.blockedIds);
    res.json({ posts: includeBookmarkState(visiblePosts, viewer?.savedPosts) });
  } catch (error) {
    res.status(500).json({ message: "Could not search posts." });
  }
};

// POST /api/posts/:id/bookmark - atomically toggle a post in the current user's saved list
export const toggleBookmark = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const postId = new mongoose.Types.ObjectId(req.params.id);
    const post = await Post.findById(postId).select("author");
    if (!post || await usersAreBlocked(req.userId, post.author)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const user = await User.findOneAndUpdate(
      { _id: req.userId },
      [
        {
          $set: {
            savedPosts: {
              $cond: [
                { $in: [postId, { $ifNull: ["$savedPosts", []] }] },
                {
                  $filter: {
                    input: { $ifNull: ["$savedPosts", []] },
                    as: "savedPost",
                    cond: { $ne: ["$$savedPost", postId] },
                  },
                },
                { $concatArrays: [{ $ifNull: ["$savedPosts", []] }, [postId]] },
              ],
            },
            bookmarkCollections: {
              $cond: [
                { $in: [postId, { $ifNull: ["$savedPosts", []] }] },
                { $map: {
                  input: { $ifNull: ["$bookmarkCollections", []] }, as: "collection",
                  in: { $mergeObjects: ["$$collection", { postIds: {
                    $filter: { input: { $ifNull: ["$$collection.postIds", []] }, as: "id", cond: { $ne: ["$$id", postId] } },
                  } }] },
                } },
                { $ifNull: ["$bookmarkCollections", []] },
              ],
            },
          },
        },
      ],
      { new: true, projection: "savedPosts" }
    );
    if (!user) return res.status(404).json({ message: "User not found." });

    res.json({
      isBookmarked: user.savedPosts.some((savedId) => savedId.equals(postId)),
    });
  } catch {
    res.status(500).json({ message: "Could not update the saved post." });
  }
};

// POST /api/posts - create a new post
export const createPost = async (req, res) => {
  let uploadedAsset;
  let postCreated = false;
  try {
    const text = typeof req.body.text === "string" ? req.body.text : "";
    const media = getMediaInput(req);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    const validationError = validateContent(text, media, 500, "Post");
    if (validationError) return res.status(400).json({ message: validationError });

    const mentionedUsers = await resolvePostMentions(text, req.userId);
    const taggedUsers = await resolveTaggedUsers(req.body.taggedUsers || "[]", req.userId);
    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    const post = await Post.create({
      author: req.userId,
      text: text.trim(),
      media: cleanMedia(storedMedia),
      hashtags: extractHashtags(text),
      mentions: mentionedUsers.map((mentionedUser) => mentionedUser._id),
      taggedUsers: taggedUsers.map((user) => user._id),
    });
    postCreated = true;
    await post.populate("author", AUTHOR_FIELDS);
    await post.populate("taggedUsers", AUTHOR_FIELDS);
    notifyPostMentions(post, [...new Map([...mentionedUsers, ...taggedUsers].map((user) => [String(user._id), user])).values()], req.userId);
    void notifyFollowersOfPost({
      authorId: req.userId,
      authorName: post.author.username,
      postId: post._id,
    }).catch((error) => console.error("Could not notify post followers:", error.message));

    res.status(201).json({ post });
  } catch (error) {
    if (uploadedAsset && !postCreated) await deleteMediaAssets([uploadedAsset]);
    reportMediaError(res, error, "Could not create your post.");
  }
};

// PATCH /api/posts/:id - only the post's author can edit it
export const updatePost = async (req, res) => {
  let uploadedAsset;
  let postSaved = false;
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (post.author.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only edit your own posts." });
    }

    if (Object.hasOwn(req.body, "text") && typeof req.body.text !== "string") {
      return res.status(400).json({ message: "Post text must be text." });
    }
    const text = typeof req.body.text === "string" ? req.body.text : post.text;
    const media = getMediaInput(req, post.media);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    const validationError = validateContent(
      text,
      media,
      500,
      "Post",
      isSameLegacyMedia(media, post.media)
    );
    if (validationError) return res.status(400).json({ message: validationError });

    const previousMentionIds = [...(post.mentions || []), ...(post.taggedUsers || [])];
    const mentionedUsers = await resolvePostMentions(text, req.userId);
    const taggedUsers = Object.hasOwn(req.body, "taggedUsers")
      ? await resolveTaggedUsers(req.body.taggedUsers, req.userId)
      : null;
    const previousMedia = post.media;
    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    post.text = text.trim();
    post.media = cleanMedia(storedMedia);
    post.hashtags = extractHashtags(text);
    post.mentions = mentionedUsers.map((mentionedUser) => mentionedUser._id);
    if (taggedUsers) post.taggedUsers = taggedUsers.map((user) => user._id);
    post.isEdited = true;
    post.editedAt = new Date();
    await post.save();
    postSaved = true;
    if (previousMedia?.publicId && previousMedia.publicId !== post.media?.publicId) {
      await deleteMediaAssets([previousMedia]);
    }
    await post.populate("author", AUTHOR_FIELDS);
    await post.populate("taggedUsers", AUTHOR_FIELDS);
    const tagUsers = taggedUsers || post.taggedUsers || [];
    notifyPostMentions(post, [...new Map([...mentionedUsers, ...tagUsers].map((user) => [String(user._id), user])).values()], req.userId, previousMentionIds);
    res.json({ post });
  } catch (error) {
    if (uploadedAsset && !postSaved) await deleteMediaAssets([uploadedAsset]);
    reportMediaError(res, error, "Could not update the post.");
  }
};

// DELETE /api/posts/:id - only the post's author can delete it
export const deletePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (post.author.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only delete your own posts." });
    }

    const mediaToDelete = [post.media, ...post.comments.map((comment) => comment.media)];
    await User.updateMany(
      { "bookmarkCollections.postIds": post._id },
      { $pull: { "bookmarkCollections.$[].postIds": post._id } }
    );
    await post.deleteOne();
    await deleteMediaAssets(mediaToDelete);
    res.json({ message: "Post deleted." });
  } catch (error) {
    res.status(500).json({ message: "Could not delete the post." });
  }
};

// POST /api/posts/:id/like - toggle a like on a post
export const toggleLike = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (await usersAreBlocked(req.userId, post.author)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const alreadyLiked = post.likes.some((id) => id.toString() === req.userId);

    if (alreadyLiked) {
      post.likes = post.likes.filter((id) => id.toString() !== req.userId);
    } else {
      post.likes.push(req.userId);
    }

    await post.save();
    if (!alreadyLiked && post.author.toString() !== req.userId) {
      const actor = await User.findById(req.userId).select("username");
      void notifyUser({
        userId: post.author,
        actorId: req.userId,
        postId: post._id,
        title: "New like",
        body: `${actor?.username || "Someone"} liked your post.`,
        url: `#/post/${post._id}`,
        tag: `like-${post._id}-${req.userId}`,
        inAppType: "like",
      }).catch((error) => console.error("Could not notify post author:", error.message));
    }
    res.json({ likes: post.likes });
  } catch (error) {
    res.status(500).json({ message: "Could not update the like." });
  }
};

export const getPost = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Post not found." });
  try {
    const restrictions = await getVisibilityRestrictions(req.userId);
    if (!restrictions) return res.status(404).json({ message: "Post not found." });
    const post = await Post.findOne({ _id: req.params.id, author: { $nin: restrictions.hiddenIds } })
      .populate("author", AUTHOR_FIELDS).populate("taggedUsers", AUTHOR_FIELDS).populate("comments.user", AUTHOR_FIELDS);
    if (!post) return res.status(404).json({ message: "Post not found." });
    const viewer = await User.findById(req.userId).select("savedPosts");
    const visible = filterBlockedComments([post], restrictions.blockedIds);
    res.json({ post: includeBookmarkState(visible, viewer?.savedPosts || [])[0] });
  } catch {
    res.status(500).json({ message: "Could not load this post." });
  }
};

// POST /api/posts/:id/comments - add a comment to a post
export const addComment = async (req, res) => {
  let uploadedAsset;
  let commentSaved = false;
  try {
    const text = typeof req.body.text === "string" ? req.body.text : "";
    const media = getMediaInput(req);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    const validationError = validateContent(text, media, 280, "Reply");
    if (validationError) return res.status(400).json({ message: validationError });

    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (await usersAreBlocked(req.userId, post.author)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const parentId = req.body.parentId || null;
    const parent = parentId && mongoose.isValidObjectId(parentId) ? post.comments.id(parentId) : null;
    if (parentId && (!parent || parent.parentId)) {
      return res.status(400).json({ message: "Choose a top level comment to reply to." });
    }

    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    post.comments.push({ user: req.userId, text: text.trim(), media: cleanMedia(storedMedia), parentId });
    await post.save();
    commentSaved = true;
    await post.populate("comments.user", AUTHOR_FIELDS);
    const restrictions = await getVisibilityRestrictions(req.userId);
    const visibleComments = filterBlockedComments([post], restrictions.blockedIds)[0].comments;
    if (post.author.toString() !== req.userId) {
      const actor = post.comments[post.comments.length - 1]?.user;
      void notifyUser({
        userId: post.author,
        actorId: req.userId,
        postId: post._id,
        title: "New reply",
        body: `${actor?.username || "Someone"} replied to your post.`,
        url: `#/post/${post._id}`,
        tag: `reply-${post._id}-${post.comments[post.comments.length - 1]?._id}`,
        inAppType: "comment",
      }).catch((error) => console.error("Could not notify post author:", error.message));
    }
    const parentAuthorId = parent && String(parent.user?._id || parent.user);
    if (parentAuthorId && parentAuthorId !== req.userId && parentAuthorId !== post.author.toString()) {
      void notifyUser({
        userId: parentAuthorId, actorId: req.userId, postId: post._id,
        title: "New comment reply", body: "Someone replied to your comment.",
        url: `#/post/${post._id}`, tag: `reply-${post._id}-${post.comments.at(-1)._id}`,
        inAppType: "comment",
      }).catch((error) => console.error("Could not notify comment author:", error.message));
    }

    res.status(201).json({ comments: visibleComments });
  } catch (error) {
    if (uploadedAsset && !commentSaved) await deleteMediaAssets([uploadedAsset]);
    reportMediaError(res, error, "Could not add your comment.");
  }
};

// PATCH /api/posts/:id/comments/:commentId - only the comment's author can edit it
export const updateComment = async (req, res) => {
  let uploadedAsset;
  let commentSaved = false;
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (await usersAreBlocked(req.userId, post.author)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: "Reply not found." });
    if (comment.user.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only edit your own replies." });
    }

    if (Object.hasOwn(req.body, "text") && typeof req.body.text !== "string") {
      return res.status(400).json({ message: "Reply text must be text." });
    }
    const text = typeof req.body.text === "string" ? req.body.text : comment.text;
    const media = getMediaInput(req, comment.media);
    if (media === false) return res.status(400).json({ message: "This attachment is not valid." });
    const validationError = validateContent(
      text,
      media,
      280,
      "Reply",
      isSameLegacyMedia(media, comment.media)
    );
    if (validationError) return res.status(400).json({ message: validationError });

    const previousMedia = comment.media;
    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    comment.text = text.trim();
    comment.media = cleanMedia(storedMedia);
    comment.isEdited = true;
    comment.editedAt = new Date();
    await post.save();
    commentSaved = true;
    if (previousMedia?.publicId && previousMedia.publicId !== comment.media?.publicId) {
      await deleteMediaAssets([previousMedia]);
    }
    await post.populate("comments.user", AUTHOR_FIELDS);
    res.json({ comment: post.comments.id(req.params.commentId) });
  } catch (error) {
    if (uploadedAsset && !commentSaved) await deleteMediaAssets([uploadedAsset]);
    reportMediaError(res, error, "Could not update the reply.");
  }
};

// DELETE /api/posts/:id/comments/:commentId - only the reply's author can delete it
export const deleteComment = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (await usersAreBlocked(req.userId, post.author)) {
      return res.status(404).json({ message: "Post not found." });
    }

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: "Reply not found." });
    if (comment.user.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only delete your own replies." });
    }

    const children = post.comments.filter((item) => String(item.parentId) === String(comment._id));
    const mediaToDelete = comment.media;
    children.forEach((item) => { item.parentId = null; });
    post.comments.pull(req.params.commentId);
    await post.save();
    await deleteMediaAssets([mediaToDelete]);
    res.json({ message: "Reply deleted." });
  } catch (error) {
    res.status(500).json({ message: "Could not delete the reply." });
  }
};
