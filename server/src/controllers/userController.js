import User from "../models/User.js";
import Post from "../models/Post.js";
import { notifyUser } from "../services/pushNotifications.js";

// GET /api/users/:username - a public profile page with that user's posts
export const getUserProfile = async (req, res) => {
  try {
    const user = await User.findOne({ username: req.params.username }).select(
      "username bio avatarColor profilePhoto createdAt following interests"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const posts = await Post.find({ author: user._id })
      .sort({ createdAt: -1 })
      .populate("author", "username avatarColor profilePhoto")
      .populate("comments.user", "username avatarColor profilePhoto");

    const [followerCount, viewer] = await Promise.all([
      User.countDocuments({ following: user._id }),
      req.userId ? User.findById(req.userId).select("following") : null,
    ]);

    res.json({
      user: {
        _id: user._id,
        username: user.username,
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: user.profilePhoto,
        ...(req.userId === user._id.toString() ? { interests: user.interests || [] } : {}),
        createdAt: user.createdAt,
        followerCount,
        followingCount: user.following.length,
        isFollowing: Boolean(viewer?.following.some((id) => id.toString() === user._id.toString())),
      },
      posts,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load this profile." });
  }
};

export const followUser = async (req, res) => {
  try {
    const target = await User.findOne({ username: req.params.username }).select("_id following");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (target._id.toString() === req.userId) {
      return res.status(400).json({ message: "You cannot follow yourself." });
    }
    const alreadyFollowing = await User.exists({
      _id: req.userId,
      following: target._id,
    });

    const currentUser = await User.findByIdAndUpdate(
      req.userId,
      { $addToSet: { following: target._id } },
      { new: true }
    ).select("username following");
    if (!currentUser) return res.status(404).json({ message: "User not found." });

    const followerCount = await User.countDocuments({ following: target._id });
    if (!alreadyFollowing) {
      void notifyUser({
        userId: target._id,
        title: "New follower",
        body: `${currentUser.username} started following you.`,
        url: `#/profile/${encodeURIComponent(currentUser.username)}`,
        tag: `follow-${req.userId}`,
      }).catch((error) => console.error("Could not notify followed user:", error.message));
    }
    res.json({
      isFollowing: true,
      followerCount,
      followingCount: currentUser.following.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not follow this user." });
  }
};

export const unfollowUser = async (req, res) => {
  try {
    const target = await User.findOne({ username: req.params.username }).select("_id");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (target._id.toString() === req.userId) {
      return res.status(400).json({ message: "You cannot unfollow yourself." });
    }

    const currentUser = await User.findByIdAndUpdate(
      req.userId,
      { $pull: { following: target._id } },
      { new: true }
    ).select("following");
    if (!currentUser) return res.status(404).json({ message: "User not found." });

    const followerCount = await User.countDocuments({ following: target._id });
    res.json({
      isFollowing: false,
      followerCount,
      followingCount: currentUser.following.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Could not unfollow this user." });
  }
};

// PATCH /api/users/me - update your own profile details
export const updateProfile = async (req, res) => {
  try {
    const updates = {};

    if (Object.hasOwn(req.body, "bio")) {
      if (typeof req.body.bio !== "string") {
        return res.status(400).json({ message: "Bio must be text." });
      }
      updates.bio = req.body.bio.slice(0, 160);
    }

    if (Object.hasOwn(req.body, "profilePhoto")) {
      const { profilePhoto } = req.body;
      if (
        profilePhoto !== null &&
        (typeof profilePhoto !== "string" ||
          profilePhoto.length > 2_000_000 ||
          !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(profilePhoto))
      ) {
        return res.status(400).json({ message: "Choose a valid image under 1.5 MB." });
      }
      updates.profilePhoto = profilePhoto;
    }

    if (Object.hasOwn(req.body, "interests")) {
      const { interests } = req.body;
      if (
        !Array.isArray(interests) ||
        interests.length > 10 ||
        interests.some((interest) =>
          typeof interest !== "string" ||
          !interest.trim() ||
          interest.trim().length > 40
        )
      ) {
        return res.status(400).json({
          message: "Choose up to 10 topics, each 40 characters or fewer.",
        });
      }
      const uniqueInterests = new Map();
      interests.forEach((interest) => {
        const topic = interest.trim();
        const key = topic.toLowerCase();
        if (!uniqueInterests.has(key)) uniqueInterests.set(key, topic);
      });
      updates.interests = [...uniqueInterests.values()];
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No profile details were provided." });
    }

    const user = await User.findByIdAndUpdate(req.userId, updates, { new: true });

    res.json({
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        bio: user.bio,
        avatarColor: user.avatarColor,
        profilePhoto: user.profilePhoto,
        interests: user.interests || [],
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Could not update your profile." });
  }
};
