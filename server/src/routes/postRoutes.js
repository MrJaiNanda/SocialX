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
import { requireAuth } from "../middleware/auth.js";
import { uploadMedia } from "../middleware/upload.js";

const router = express.Router();

// All post routes require the user to be logged in
router.use(requireAuth);

router.get("/", getFeed);
router.get("/search", searchPosts);
router.get("/:id", getPost);
router.post("/:id/bookmark", toggleBookmark);
router.post("/", uploadMedia, createPost);
router.patch("/:id", uploadMedia, updatePost);
router.delete("/:id", deletePost);
router.post("/:id/like", toggleLike);
router.post("/:id/comments", uploadMedia, addComment);
router.patch("/:id/comments/:commentId", uploadMedia, updateComment);
router.delete("/:id/comments/:commentId", deleteComment);

export default router;
