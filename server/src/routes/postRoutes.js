import express from "express";
import {
  getFeed,
  getPost,
  searchPosts,
  createPost,
  updatePost,
  deletePost,
  toggleLike,
  addComment,
  updateComment,
  deleteComment,
  toggleBookmark,
} from "../controllers/postController.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { uploadMedia } from "../middleware/upload.js";

const router = express.Router();

router.get("/", optionalAuth, getFeed);
router.get("/search", optionalAuth, searchPosts);
router.get("/:id", optionalAuth, getPost);
router.post("/:id/bookmark", requireAuth, toggleBookmark);
router.post("/", requireAuth, uploadMedia, createPost);
router.patch("/:id", requireAuth, uploadMedia, updatePost);
router.delete("/:id", requireAuth, deletePost);
router.post("/:id/like", requireAuth, toggleLike);
router.post("/:id/comments", requireAuth, uploadMedia, addComment);
router.patch("/:id/comments/:commentId", requireAuth, uploadMedia, updateComment);
router.delete("/:id/comments/:commentId", requireAuth, deleteComment);

export default router;
