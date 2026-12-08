import User from "../models/User.js";
import Post from "../models/Post.js";

// GET /api/users/:username - a public profile page with that user's posts
export const getUserProfile = async (req, res) => {
  try {
    const user = await User.findOne({ username: req.params.username }).select(
      "username bio avatarColor profilePhoto createdAt"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const posts = await Post.find({ author: user._id })
      .sort({ createdAt: -1 })
      .populate("author", "username avatarColor profilePhoto")
      .populate("comments.user", "username avatarColor profilePhoto");

    res.json({ user, posts });
  } catch (error) {
    res.status(500).json({ message: "Could not load this profile." });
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
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Could not update your profile." });
  }
};
