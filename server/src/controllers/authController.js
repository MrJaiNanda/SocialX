import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import User from "../models/User.js";

// Color Described here
// assign to new users for their avatar initial.
const AVATAR_COLORS = ["#2D5BFF", "#E1493C", "#0F9D58", "#8C3BFF", "#D97B00"];

const createToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

const RESET_OTP_LIFETIME_MS = 10 * 60 * 1000;
const RESET_OTP_COOLDOWN_MS = 60 * 1000;
const RESET_OTP_MAX_ATTEMPTS = 5;

const hashResetOtp = (otp) =>
  createHmac("sha256", process.env.JWT_SECRET).update(otp).digest("hex");

const createMailer = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !process.env.SMTP_FROM) {
    return null;
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
};

// Shape the user object we send back to the client
const toPublicUser = (user) => ({
  id: user._id,
  username: user.username,
  displayName: user.displayName || user.username,
  email: user.email,
  bio: user.bio,
  avatarColor: user.avatarColor,
  profilePhoto: user.profilePhoto,
  interests: user.interests || [],
  emailVerified: Boolean(user.emailVerified),
});

export const register = async (req, res) => {
  try {
    const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const { password } = req.body;

    if (!username || !email || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Username, email, and password are all required." });
    }
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      return res.status(400).json({
        message: "Username must be 3–20 characters and use only letters, numbers, or underscores.",
      });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const existingUser = await User.findOne({
      $or: [
        { email },
        { username: { $regex: `^${username}$`, $options: "i" } },
      ],
    });
    if (existingUser) {
      return res.status(409).json({ message: "That username or email is already taken." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    const user = await User.create({
      username,
      displayName: username,
      email,
      password: hashedPassword,
      avatarColor,
    });

    const token = createToken(user._id);
    res.status(201).json({ token, user: toPublicUser(user) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "That username or email is already taken." });
    }
    res.status(500).json({ message: "Something went wrong while creating your account." });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const token = createToken(user._id);
    res.json({ token, user: toPublicUser(user) });
  } catch (error) {
    res.status(500).json({ message: "Something went wrong while logging you in." });
  }
};

export const requestPasswordReset = async (req, res) => {
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }

    const mailer = createMailer();
    if (!mailer) {
      return res.status(503).json({ message: "Password reset email is not configured. Contact support." });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.json({ message: "If an account exists for that email, a verification code has been sent." });
    }

    const now = new Date();
    if (
      user.passwordResetRequestedAt &&
      now.getTime() - user.passwordResetRequestedAt.getTime() < RESET_OTP_COOLDOWN_MS
    ) {
      return res.json({ message: "If an account exists for that email, a verification code has been sent." });
    }

    const otp = randomInt(0, 1_000_000).toString().padStart(6, "0");
    user.passwordResetOtpHash = hashResetOtp(otp);
    user.passwordResetExpiresAt = new Date(now.getTime() + RESET_OTP_LIFETIME_MS);
    user.passwordResetRequestedAt = now;
    user.passwordResetAttempts = 0;
    await user.save();

    try {
      await mailer.sendMail({
        from: process.env.SMTP_FROM,
        to: user.email,
        subject: "Your SocialX password reset code",
        text: `Your SocialX password reset code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      user.passwordResetOtpHash = null;
      user.passwordResetExpiresAt = null;
      user.passwordResetRequestedAt = null;
      user.passwordResetAttempts = 0;
      await user.save();
      console.error("Could not send password reset email:", error.message);
      return res.status(502).json({ message: "Could not send the verification email. Please try again later." });
    }

    res.json({ message: "If an account exists for that email, a verification code has been sent." });
  } catch (error) {
    res.status(500).json({ message: "Could not start password reset. Please try again later." });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const otp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";
    const { password } = req.body;

    if (!email || !/^\d{6}$/.test(otp) || typeof password !== "string") {
      return res.status(400).json({ message: "Enter your email, six-digit code, and new password." });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const user = await User.findOne({ email });
    const now = new Date();
    if (user?.passwordResetAttempts >= RESET_OTP_MAX_ATTEMPTS) {
      return res.status(429).json({ message: "Too many incorrect codes. Request a new code." });
    }
    if (
      !user ||
      !user.passwordResetOtpHash ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt <= now
    ) {
      return res.status(400).json({ message: "The code is invalid or expired. Request a new code." });
    }
    const suppliedHash = Buffer.from(hashResetOtp(otp), "hex");
    const savedHash = Buffer.from(user.passwordResetOtpHash, "hex");
    const matches = suppliedHash.length === savedHash.length && timingSafeEqual(suppliedHash, savedHash);
    if (!matches) {
      user.passwordResetAttempts += 1;
      if (user.passwordResetAttempts >= RESET_OTP_MAX_ATTEMPTS) {
        user.passwordResetOtpHash = null;
        user.passwordResetExpiresAt = null;
      }
      await user.save();
      return res.status(400).json({
        message: user.passwordResetAttempts >= RESET_OTP_MAX_ATTEMPTS
          ? "Too many incorrect codes. Request a new code."
          : "The code is invalid or expired.",
      });
    }

    user.password = await bcrypt.hash(password, 10);
    user.passwordResetOtpHash = null;
    user.passwordResetExpiresAt = null;
    user.passwordResetRequestedAt = null;
    user.passwordResetAttempts = 0;
    await user.save();
    res.json({ message: "Password updated. You can now log in with your new password." });
  } catch (error) {
    res.status(500).json({ message: "Could not reset your password. Please try again later." });
  }
};

// Used on app load to check if the saved token is still valid,
// and to fetch the current user's info.
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ user: toPublicUser(user) });
  } catch (error) {
    res.status(500).json({ message: "Something went wrong." });
  }
};
