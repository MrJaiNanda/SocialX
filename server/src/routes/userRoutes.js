import express from "express";
import {
  getUserProfile,
  updateProfile,
  followUser,
  unfollowUser,
  searchUsers,
  requestEmailVerification,
  confirmEmailVerification,
  updateProfilePhoto,
  removeProfilePhoto,
  getBookmarkedPosts,
  toggleBlockUser,
  toggleMuteUser,
  getModerationLists,
} from "../controllers/userController.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { uploadMedia } from "../middleware/upload.js";

const router = express.Router();

router.get("/search", requireAuth, searchUsers);
router.get("/me/bookmarks", requireAuth, getBookmarkedPosts);
router.get("/me/moderation", requireAuth, getModerationLists);
router.post("/:id/block", requireAuth, toggleBlockUser);
router.post("/:id/mute", requireAuth, toggleMuteUser);
router.post("/me/verification/email/request", requireAuth, requestEmailVerification);
router.post("/me/verification/email/confirm", requireAuth, confirmEmailVerification);
router.post("/me/photo", requireAuth, uploadMedia, updateProfilePhoto);
router.delete("/me/photo", requireAuth, removeProfilePhoto);
router.get("/:username", optionalAuth, getUserProfile);
router.post("/:username/follow", requireAuth, followUser);
router.delete("/:username/follow", requireAuth, unfollowUser);
router.patch("/me", requireAuth, updateProfile);

export default router;
