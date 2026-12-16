import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { getConversations, getConversation, sendMessage } from "../controllers/chatController.js";

const router = express.Router();

router.get("/conversations", requireAuth, getConversations);
router.get("/:username", requireAuth, getConversation);
router.post("/:username/messages", requireAuth, sendMessage);

export default router;
