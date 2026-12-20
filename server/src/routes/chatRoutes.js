import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  getConversations,
  getConversation,
  openConversationWithUser,
  sendMessage,
  deleteMessage,
  markMessagesRead,
  reactToMessage,
} from "../controllers/chatController.js";
import { uploadMedia } from "../middleware/upload.js";

const router = express.Router();

router.get("/conversations", requireAuth, getConversations);
router.post("/with/:userId", requireAuth, openConversationWithUser);
router.get("/:username", requireAuth, getConversation);
router.post("/:username/messages", requireAuth, uploadMedia, sendMessage);
router.post("/:username/read", requireAuth, markMessagesRead);
router.post("/:username/messages/:messageId/reaction", requireAuth, reactToMessage);
router.delete("/:username/messages/:messageId", requireAuth, deleteMessage);

export default router;
