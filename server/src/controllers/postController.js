import Post from "../models/Post.js";
import User from "../models/User.js";
import {
  notifyFollowersOfPost,
  notifyUser,
} from "../services/pushNotifications.js";

// Shared fields to pull in for the post author and comment authors,
// so the client always has an avatar color + username to display.
const AUTHOR_FIELDS = "username avatarColor profilePhoto";
const STICKERS = new Set(["😀", "😂", "🥰", "😎", "🤔", "😭", "🎉", "🔥", "❤️", "👍", "🙌", "✨"]);
const contentNames = { Post: "Posts", Reply: "Replies" };
const MAX_PHOTO_LENGTH = 1_600_000;
const MAX_AUDIO_LENGTH = 3_000_000;
const MAX_VIDEO_LENGTH = 4_200_000;

const validateContent = (text, media, maxLength, label) => {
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
  if (media.type === "sticker" && STICKERS.has(media.value)) return null;
  if (
    media.type === "photo" &&
    typeof media.value === "string" &&
    media.value.length <= MAX_PHOTO_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(media.value)
  ) return null;
  if (
    media.type === "audio" &&
    typeof media.value === "string" &&
    media.value.length <= MAX_AUDIO_LENGTH &&
    /^data:audio\/(?:webm|ogg|mp4|mpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(media.value)
  ) return null;
  if (
    media.type === "video" &&
    typeof media.value === "string" &&
    media.value.length <= MAX_VIDEO_LENGTH &&
    /^data:video\/(?:mp4|webm|quicktime);base64,[A-Za-z0-9+/]+={0,2}$/.test(media.value)
  ) return null;
  if (media.type === "gif" && typeof media.value === "string" && media.value.length <= 2000) {
    try {
      if (new URL(media.value).protocol === "https:") return null;
    } catch {
      return "Enter a valid HTTPS GIF image URL.";
    }
  }
  return "Choose a valid photo, video, HTTPS GIF image URL, or sticker.";
};

const cleanMedia = (media) =>
  media ? { type: media.type, value: media.value } : null;

// GET /api/posts - the main feed, newest posts first
export const getFeed = async (req, res) => {
  try {
    const feedType = req.query.feed || "all";
    if (!["all", "following"].includes(feedType)) {
      return res.status(400).json({ message: "Choose the all or following feed." });
    }

    let query = {};
    if (feedType === "following") {
      const user = await User.findById(req.userId).select("following");
      if (!user) return res.status(404).json({ message: "User not found." });
      query = { author: { $in: user.following } };
    }

    const posts = await Post.find(query)
      .sort({ createdAt: -1 })
      .populate("author", AUTHOR_FIELDS)
      .populate("comments.user", AUTHOR_FIELDS);

    res.json({ posts });
  } catch (error) {
    res.status(500).json({ message: "Could not load the feed." });
  }
};

// POST /api/posts - create a new post
export const createPost = async (req, res) => {
  try {
    const { text = "", media = null } = req.body;
    const validationError = validateContent(text, media, 500, "Post");
    if (validationError) return res.status(400).json({ message: validationError });

    const post = await Post.create({
      author: req.userId,
      text: text.trim(),
      media: cleanMedia(media),
    });
    await post.populate("author", AUTHOR_FIELDS);
    void notifyFollowersOfPost({
      authorId: req.userId,
      authorName: post.author.username,
      postId: post._id,
    }).catch((error) => console.error("Could not notify post followers:", error.message));

    res.status(201).json({ post });
  } catch (error) {
    res.status(500).json({ message: "Could not create your post." });
  }
};

// PATCH /api/posts/:id - only the post's author can edit it
export const updatePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (post.author.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only edit your own posts." });
    }

    const { text = post.text, media = post.media } = req.body;
    const validationError = validateContent(text, media, 500, "Post");
    if (validationError) return res.status(400).json({ message: validationError });

    post.text = text.trim();
    post.media = cleanMedia(media);
    await post.save();
    res.json({ post });
  } catch (error) {
    res.status(500).json({ message: "Could not update the post." });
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

    await post.deleteOne();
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
  try {
    const { text = "", media = null } = req.body;
    const validationError = validateContent(text, media, 280, "Reply");
    if (validationError) return res.status(400).json({ message: validationError });

    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });

    post.comments.push({ user: req.userId, text: text.trim(), media: cleanMedia(media) });
    await post.save();
    await post.populate("comments.user", AUTHOR_FIELDS);
    if (post.author.toString() !== req.userId) {
      const actor = post.comments[post.comments.length - 1]?.user;
      void notifyUser({
        userId: post.author,
        title: "New reply",
        body: `${actor?.username || "Someone"} replied to your post.`,
        url: "#/",
        tag: `reply-${post._id}-${post.comments[post.comments.length - 1]?._id}`,
      }).catch((error) => console.error("Could not notify post author:", error.message));
    }

    res.status(201).json({ comments: post.comments });
  } catch (error) {
    res.status(500).json({ message: "Could not add your comment." });
  }
};

// PATCH /api/posts/:id/comments/:commentId - only the comment's author can edit it
export const updateComment = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found." });

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: "Reply not found." });
    if (comment.user.toString() !== req.userId) {
      return res.status(403).json({ message: "You can only edit your own replies." });
    }

    const { text = comment.text, media = comment.media } = req.body;
    const validationError = validateContent(text, media, 280, "Reply");
    if (validationError) return res.status(400).json({ message: validationError });

    comment.text = text.trim();
    comment.media = cleanMedia(media);
    await post.save();
    await post.populate("comments.user", AUTHOR_FIELDS);
    res.json({ comment: post.comments.id(req.params.commentId) });
  } catch (error) {
    res.status(500).json({ message: "Could not update the reply." });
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

    post.comments.pull(req.params.commentId);
    await post.save();
    res.json({ message: "Reply deleted." });
  } catch (error) {
    res.status(500).json({ message: "Could not delete the reply." });
  }
};
