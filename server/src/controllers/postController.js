import Post from "../models/Post.js";
import User from "../models/User.js";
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
  parseMediaPayload,
} from "../services/mediaPayload.js";

// Shared fields to pull in for the post author and comment authors,
// so the client always has an avatar color + username to display.
const AUTHOR_FIELDS = "username avatarColor profilePhoto";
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
    };
  }

  const media = parseMediaPayload(req.body.media);
  if (media === false) return false;
  if (media === undefined) return existing;
  if (isSameLegacyMedia(media, existing)) return existing;
  if (isSameCloudMedia(media, existing)) return existing;
  if (media?.url) return false;
  return media;
};

const uploadSubmittedMedia = async (media) => {
  if (!media?.file) return media;
  const uploaded = await uploadMediaBuffer(media.file.buffer, {
    folder: media.folder,
    resourceType: media.resourceType,
  });
  return { type: media.type, ...uploaded };
};

const reportMediaError = (res, error, fallbackMessage) =>
  res.status(error.status || 500).json({
    message: error.status === 503 ? error.message : fallbackMessage,
  });

// GET /api/posts - the main feed, newest posts first
export const getFeed = async (req, res) => {
  try {
    const feedType = req.query.feed || "all";
    if (!["all", "following"].includes(feedType)) {
      return res.status(400).json({ message: "Choose the all or following feed." });
    }

    const user = await User.findById(req.userId).select("following interests");
    if (!user) return res.status(404).json({ message: "User not found." });
    const query = feedType === "following"
      ? { author: { $in: user.following } }
      : {};

    let posts = await Post.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .populate("author", AUTHOR_FIELDS)
      .populate("comments.user", AUTHOR_FIELDS);

    if (feedType === "all" && posts.length > 0) {
      const relevantAuthors = [user._id, ...user.following];
      const authoredPosts = await Post.find({ author: { $in: relevantAuthors } })
        .select("text")
        .sort({ createdAt: -1 })
        .limit(200);
      const inferredTopics = inferTopics(authoredPosts);
      posts = rankByTopicRelevance(posts, user.interests || [], inferredTopics);
    }

    res.json({ posts });
  } catch (error) {
    res.status(500).json({ message: "Could not load the feed." });
  }
};

// GET /api/posts/search?q=... - find posts by their text
export const searchPosts = async (req, res) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (!query) return res.json({ posts: [] });
    if (query.length < 2) {
      return res.status(400).json({ message: "Enter at least 2 characters to search." });
    }

    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const posts = await Post.find({ text: { $regex: escapedQuery, $options: "i" } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .populate("author", AUTHOR_FIELDS)
      .populate("comments.user", AUTHOR_FIELDS);

    res.json({ posts });
  } catch (error) {
    res.status(500).json({ message: "Could not search posts." });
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

    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    const post = await Post.create({
      author: req.userId,
      text: text.trim(),
      media: cleanMedia(storedMedia),
    });
    postCreated = true;
    await post.populate("author", AUTHOR_FIELDS);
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

    const previousMedia = post.media;
    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    post.text = text.trim();
    post.media = cleanMedia(storedMedia);
    await post.save();
    postSaved = true;
    if (previousMedia?.publicId && previousMedia.publicId !== post.media?.publicId) {
      await deleteMediaAssets([previousMedia]);
    }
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
        title: "New like",
        body: `${actor?.username || "Someone"} liked your post.`,
        url: "#/",
        tag: `like-${post._id}-${req.userId}`,
      }).catch((error) => console.error("Could not notify post author:", error.message));
    }
    res.json({ likes: post.likes });
  } catch (error) {
    res.status(500).json({ message: "Could not update the like." });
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

    const storedMedia = await uploadSubmittedMedia(media);
    uploadedAsset = media?.file ? storedMedia : null;
    post.comments.push({ user: req.userId, text: text.trim(), media: cleanMedia(storedMedia) });
    await post.save();
    commentSaved = true;
    await post.populate("comments.user", AUTHOR_FIELDS);
    if (post.author.toString() !== req.userId) {
      const actor = post.comments[post.comments.length - 1]?.user;
      void notifyUser({
        userId: post.author,
        title: "New reply",
        body: `${actor?.username || "Someone"} replied to your post.`,
        url: "#/",
        tag: `reply-${post._id}-${post.comments[post.comments.length - 1]?._id}`,
        inAppType: "reply",
      }).catch((error) => console.error("Could not notify post author:", error.message));
    }

    res.status(201).json({ comments: post.comments });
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

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: "Reply not found." });
    if (comment.user.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only edit your own replies." });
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

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: "Reply not found." });
    if (comment.user.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only delete your own replies." });
    }

    const mediaToDelete = comment.media;
    post.comments.pull(req.params.commentId);
    await post.save();
    await deleteMediaAssets([mediaToDelete]);
    res.json({ message: "Reply deleted." });
  } catch (error) {
    res.status(500).json({ message: "Could not delete the reply." });
  }
};
