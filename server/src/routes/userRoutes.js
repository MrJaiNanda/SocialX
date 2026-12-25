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
import {
  listCollections, createCollection, renameCollection, deleteCollection, setCollectionPost, getCollectionPosts,
} from "../controllers/bookmarkCollectionController.js";

const router = express.Router();

router.get("/search", optionalAuth, searchUsers);
router.get("/me/bookmarks", requireAuth, getBookmarkedPosts);
router.get("/me/bookmark-collections", requireAuth, listCollections);
router.post("/me/bookmark-collections", requireAuth, createCollection);
router.patch("/me/bookmark-collections/:collectionId", requireAuth, renameCollection);
router.delete("/me/bookmark-collections/:collectionId", requireAuth, deleteCollection);
router.get("/me/bookmark-collections/:collectionId/posts", requireAuth, getCollectionPosts);
router.put("/me/bookmark-collections/:collectionId/posts/:postId", requireAuth, setCollectionPost);
router.delete("/me/bookmark-collections/:collectionId/posts/:postId", requireAuth, setCollectionPost);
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
