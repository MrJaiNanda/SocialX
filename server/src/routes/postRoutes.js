import express from "express";
import {
  getFeed,
  searchPosts,
  createPost,
  updatePost,
  deletePost,
  toggleLike,
  addComment,
  updateComment,
  deleteComment,
} from "../controllers/postController.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// All post routes require the user to be logged in
router.use(requireAuth);

router.get("/", getFeed);
router.get("/search", searchPosts);
router.post("/", createPost);
router.patch("/:id", updatePost);
router.delete("/:id", deletePost);
router.post("/:id/like", toggleLike);
router.post("/:id/comments", addComment);
router.patch("/:id/comments/:commentId", updateComment);
router.delete("/:id/comments/:commentId", deleteComment);

export default router;
