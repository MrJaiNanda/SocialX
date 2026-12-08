import express from "express";
import { getGifs } from "../controllers/gifController.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.get("/", requireAuth, getGifs);

export default router;
