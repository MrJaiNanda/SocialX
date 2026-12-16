import express from "express";
import {
  getUserProfile,
  updateProfile,
  followUser,
  unfollowUser,
  searchUsers,
  requestEmailVerification,
  confirmEmailVerification,
} from "../controllers/userController.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.get("/search", requireAuth, searchUsers);
router.post("/me/verification/email/request", requireAuth, requestEmailVerification);
router.post("/me/verification/email/confirm", requireAuth, confirmEmailVerification);
router.get("/:username", optionalAuth, getUserProfile);
router.post("/:username/follow", requireAuth, followUser);
router.delete("/:username/follow", requireAuth, unfollowUser);
router.patch("/me", requireAuth, updateProfile);

export default router;
