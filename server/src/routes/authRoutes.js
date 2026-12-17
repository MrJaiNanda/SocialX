import express from "express";
import {
  blockDirectRegistration,
  login,
  getMe,
  requestPasswordReset,
  resetPassword,
  requestSignupOtp,
  resendSignupOtp,
  verifySignupOtp,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import {
  signupOtpRequestLimiter,
  signupOtpVerifyLimiter,
} from "../middleware/signupOtpRateLimit.js";

const router = express.Router();

router.post("/register", blockDirectRegistration);
router.post("/register/request-otp", signupOtpRequestLimiter, requestSignupOtp);
router.post("/register/resend-otp", signupOtpRequestLimiter, resendSignupOtp);
router.post("/register/verify-otp", signupOtpVerifyLimiter, verifySignupOtp);
router.post("/login", login);
router.post("/forgot-password", requestPasswordReset);
router.post("/reset-password", resetPassword);
router.get("/me", requireAuth, getMe);

export default router;
