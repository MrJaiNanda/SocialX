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
        inAppType: "reply",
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
