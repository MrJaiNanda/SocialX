import express from "express";
import {
  getNotifications,
  getRecentInAppNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  getPushConfiguration,
  savePushSubscription,
  removePushSubscription,
} from "../controllers/notificationController.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.use(requireAuth);
router.get("/", getNotifications);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:notificationId/read", markNotificationRead);
router.get("/in-app", getRecentInAppNotifications);
router.get("/push/config", getPushConfiguration);
router.post("/push/subscription", savePushSubscription);
router.delete("/push/subscription", removePushSubscription);

export default router;
