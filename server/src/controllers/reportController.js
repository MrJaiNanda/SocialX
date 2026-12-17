import mongoose from "mongoose";
import Post from "../models/Post.js";
import Report from "../models/Report.js";
import User from "../models/User.js";

const REPORT_REASONS = new Set([
  "Spam",
  "Harassment",
  "Inappropriate Content",
  "Other",
]);

export const createReport = async (req, res) => {
  const { targetType, targetId, reason } = req.body;
  if (Object.hasOwn(req.body, "details") && typeof req.body.details !== "string") {
    return res.status(400).json({ message: "Report details must be text." });
  }
  const details = typeof req.body.details === "string" ? req.body.details.trim() : "";
  if (
    !["post", "comment", "user"].includes(targetType) ||
    !mongoose.isValidObjectId(targetId) ||
    !REPORT_REASONS.has(reason) ||
    details.length > 1000
  ) {
    return res.status(400).json({ message: "Complete the report with a valid target and reason." });
  }

  try {
    const targetObjectId = new mongoose.Types.ObjectId(targetId);
    if (targetType === "user") {
      if (targetObjectId.toString() === req.userId) {
        return res.status(400).json({ message: "You cannot report your own account." });
      }
      if (!await User.exists({ _id: targetObjectId })) {
        return res.status(404).json({ message: "Reported account not found." });
      }
    } else if (targetType === "post") {
      if (!await Post.exists({ _id: targetObjectId })) {
        return res.status(404).json({ message: "Reported post not found." });
      }
    } else if (!await Post.exists({ "comments._id": targetObjectId })) {
      return res.status(404).json({ message: "Reported reply not found." });
    }

    await Report.create({
      reporter: req.userId,
      targetType,
      targetId: targetObjectId,
      reason,
      details,
    });
    res.status(201).json({ message: "Report submitted. Thank you for helping keep SocialX safe." });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "You have already reported this item." });
    }
    res.status(500).json({ message: "Could not submit your report." });
  }
};
