import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import User from "../models/User.js";
import PendingSignup from "../models/PendingSignup.js";

// Color Described here
// assign to new users for their avatar initial.
const AVATAR_COLORS = ["#2D5BFF", "#E1493C", "#0F9D58", "#8C3BFF", "#D97B00"];

const createToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

const RESET_OTP_LIFETIME_MS = 10 * 60 * 1000;
const RESET_OTP_COOLDOWN_MS = 60 * 1000;
const RESET_OTP_MAX_ATTEMPTS = 5;
const SIGNUP_OTP_LIFETIME_MS = 10 * 60 * 1000;
const SIGNUP_OTP_COOLDOWN_MS = 60 * 1000;
const SIGNUP_OTP_MAX_ATTEMPTS = 5;
const SIGNUP_OTP_MAX_RESENDS = 5;
const PENDING_SIGNUP_LIFETIME_MS = 24 * 60 * 60 * 1000;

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
  isEmailVerified: Boolean(user.isEmailVerified || user.emailVerified),
});

const hashSignupOtp = (otp, salt) =>
  createHash("sha256").update(salt).update(otp).digest("hex");

const sendSignupOtpWithGmailApi = async (email, otp) => {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_USER } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN || !GMAIL_USER) {
    throw new Error(
      "GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, and GMAIL_USER must be configured for Gmail API delivery."
    );
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GMAIL_CLIENT_ID,
      client_secret: GMAIL_CLIENT_SECRET,
      refresh_token: GMAIL_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const tokenResult = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof tokenResult.access_token !== "string") {
    throw new Error(
      `Google OAuth token refresh failed (${tokenResponse.status}): ${tokenResult.error_description || tokenResult.error || "check the Gmail OAuth credentials and refresh token."}`
    );
  }

  const from = `SocialX <${GMAIL_USER}>`;
  if ([email, GMAIL_USER].some((value) => /[\r\n]/.test(value))) {
    throw new Error("Email sender or recipient contains invalid header characters.");
  }
  const message = [
    `From: ${from}`,
    `To: ${email}`,
    "Subject: Verify your SocialX account",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    `Your SocialX verification code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
  ].join("\r\n");
  const raw = Buffer.from(message, "utf8").toString("base64url");
  const sendResponse = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenResult.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!sendResponse.ok) {
    const result = await sendResponse.json().catch(() => ({}));
    throw new Error(
      `Gmail API rejected the verification email (${sendResponse.status}): ${result.error?.message || "check the Gmail send scope and sender account."}`
    );
  }
};

export const sendSignupOtp = async (email, otp) => {
  const provider = process.env.EMAIL_PROVIDER || "smtp";
  if (provider === "gmail-api") {
    await sendSignupOtpWithGmailApi(email, otp);
    return true;
  }
  if (provider === "resend") {
    const resendApiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM || process.env.SMTP_FROM;
    if (!resendApiKey) throw new Error("RESEND_API_KEY must be configured to use Resend.");
    if (!from) throw new Error("EMAIL_FROM or SMTP_FROM must be configured for Resend.");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Verify your SocialX account",
        text: `Your SocialX verification code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(
        `Resend rejected the verification email (${response.status}): ${result.message || "check the Resend API key and sender domain."}`
      );
    }
    return true;
  }
  if (provider !== "smtp") {
    throw new Error(`Unsupported email provider "${provider}". Use "smtp" or "resend".`);
  }

  const mailer = createMailer();
  if (!mailer) {
    if (process.env.NODE_ENV === "production") return false;
    console.info(`SocialX signup verification code for ${email}: ${otp}`);
    return true;
  }
  await mailer.sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: "Verify your SocialX account",
    text: `Your SocialX verification code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
  });
  return true;
};

const normalizeSignupDetails = (body) => ({
  name: typeof body.name === "string" ? body.name.trim() : "",
  username: typeof body.username === "string" ? body.username.trim().toLowerCase() : "",
  email: typeof body.email === "string" ? body.email.trim().toLowerCase() : "",
  password: typeof body.password === "string" ? body.password : "",
});

const validateSignupDetails = ({ name, username, email, password }) => {
  if (!name || !username || !email || !password) {
    return "Name, username, email, and password are all required.";
  }
  if (name.length > 50) return "Name must be 50 characters or fewer.";
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return "Username must be 3–20 characters and use only letters, numbers, or underscores.";
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }
  if (password.length < 6 || password.length > 128) {
    return "Password must be between 6 and 128 characters.";
  }
  return null;
};

const makeSignupOtp = () => randomInt(100000, 1000000).toString();

export const getSignupOtpRetryAfterSeconds = (pending, now) => {
  if (pending.otpExpiresAt <= now) return 0;
  return Math.max(
    0,
    Math.ceil(
      (SIGNUP_OTP_COOLDOWN_MS - (now.getTime() - pending.lastSentAt.getTime())) / 1000
    )
  );
};

const sendPendingSignupOtp = async (pending, otp, now) => {
  pending.otpSalt = randomBytes(16).toString("hex");
  pending.otpHash = hashSignupOtp(otp, pending.otpSalt);
  pending.otpExpiresAt = new Date(now.getTime() + SIGNUP_OTP_LIFETIME_MS);
  pending.lastSentAt = now;
  pending.attempts = 0;
  pending.expiresAt = new Date(now.getTime() + PENDING_SIGNUP_LIFETIME_MS);
  await pending.save();
  try {
    const sent = await sendSignupOtp(pending.email, otp);
    if (!sent) throw new Error("SMTP is not configured for production.");
  } catch (error) {
    pending.otpExpiresAt = now;
    pending.lastSentAt = new Date(0);
    if (pending.resendCount > 0) pending.resendCount -= 1;
    await pending.save();
    console.error("Could not send signup verification email:", error.message);
    return false;
  }
  return true;
};

export const requestSignupOtp = async (req, res) => {
  try {
    const details = normalizeSignupDetails(req.body);
    const validationError = validateSignupDetails(details);
    if (validationError) return res.status(400).json({ message: validationError });

    const existingUser = await User.exists({
      $or: [
        { email: details.email },
        { username: details.username },
      ],
    });
    if (existingUser) {
      return res.status(409).json({ message: "That username or email is already taken." });
    }

    const now = new Date();
    await PendingSignup.deleteMany({
      expiresAt: { $lte: now },
      $or: [{ email: details.email }, { username: details.username }],
    });
    const pendingConflict = await PendingSignup.findOne({
      expiresAt: { $gt: now },
      $or: [{ email: details.email }, { username: details.username }],
    });
    if (
      pendingConflict &&
      (pendingConflict.email !== details.email || pendingConflict.username !== details.username)
    ) {
      return res.status(409).json({ message: "That username or email is already being used for signup." });
    }

    if (pendingConflict) {
      const retryAfterSeconds = getSignupOtpRetryAfterSeconds(pendingConflict, now);
      if (retryAfterSeconds > 0) {
        return res.status(429).json({
          message: "Please wait before requesting another verification code.",
          retryAfterSeconds,
        });
      }
      if (pendingConflict.resendCount >= SIGNUP_OTP_MAX_RESENDS) {
        return res.status(429).json({ message: "You have reached the maximum number of code resends." });
      }
      pendingConflict.resendCount += 1;
    }

    const otp = makeSignupOtp();
    const pending = pendingConflict || new PendingSignup({
      name: details.name,
      username: details.username,
      email: details.email,
      passwordHash: await bcrypt.hash(details.password, 10),
      otpSalt: "pending",
      otpHash: "pending",
      otpExpiresAt: new Date(now.getTime() + SIGNUP_OTP_LIFETIME_MS),
      lastSentAt: now,
      expiresAt: new Date(now.getTime() + PENDING_SIGNUP_LIFETIME_MS),
    });
    if (pendingConflict) {
      pending.name = details.name;
      pending.passwordHash = await bcrypt.hash(details.password, 10);
    }
    if (!(await sendPendingSignupOtp(pending, otp, now))) {
      return res.status(502).json({ message: "Could not send the verification email. Please try again later." });
    }
    res.status(202).json({
      message: "A verification code has been sent to your email.",
      expiresInSeconds: SIGNUP_OTP_LIFETIME_MS / 1000,
      resendAfterSeconds: SIGNUP_OTP_COOLDOWN_MS / 1000,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "That username or email is already taken." });
    }
    console.error("Could not request signup verification:", error.message);
    res.status(500).json({ message: "Could not start signup verification. Please try again." });
  }
};

export const resendSignupOtp = async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address." });
  }

  try {
    const pending = await PendingSignup.findOne({ email });
    if (!pending || pending.expiresAt <= new Date()) {
      return res.status(404).json({ message: "Signup details expired. Please start again." });
    }
    const now = new Date();
    const retryAfterSeconds = getSignupOtpRetryAfterSeconds(pending, now);
    if (retryAfterSeconds > 0) {
      return res.status(429).json({
        message: "Please wait before requesting another verification code.",
        retryAfterSeconds,
      });
    }
    if (pending.resendCount >= SIGNUP_OTP_MAX_RESENDS) {
      return res.status(429).json({ message: "You have reached the maximum number of code resends." });
    }

    const otp = makeSignupOtp();
    pending.resendCount += 1;
    if (!(await sendPendingSignupOtp(pending, otp, now))) {
      return res.status(502).json({ message: "Could not send the verification email. Please try again later." });
    }
    res.json({
      message: "A new verification code has been sent.",
      expiresInSeconds: SIGNUP_OTP_LIFETIME_MS / 1000,
      resendAfterSeconds: SIGNUP_OTP_COOLDOWN_MS / 1000,
      resendsRemaining: SIGNUP_OTP_MAX_RESENDS - pending.resendCount,
    });
  } catch (error) {
    console.error("Could not resend signup verification:", error.message);
    res.status(500).json({ message: "Could not resend the verification code." });
  }
};

export const verifySignupOtp = async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const otp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";
  if (!email || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ message: "Enter a valid email and six-digit verification code." });
  }

  try {
    const pending = await PendingSignup.findOneAndUpdate(
      {
        email,
        expiresAt: { $gt: new Date() },
        otpExpiresAt: { $gt: new Date() },
        attempts: { $lt: SIGNUP_OTP_MAX_ATTEMPTS },
        otpHash: { $ne: "" },
      },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    if (!pending) {
      const current = await PendingSignup.findOne({ email }).select("attempts expiresAt otpExpiresAt");
      if (current?.attempts >= SIGNUP_OTP_MAX_ATTEMPTS) {
        return res.status(429).json({
          message: "Too many incorrect codes. Start signup again.",
          attemptsRemaining: 0,
        });
      }
      return res.status(400).json({ message: "The code is invalid or expired. Request a new code." });
    }

    const suppliedHash = Buffer.from(hashSignupOtp(otp, pending.otpSalt), "hex");
    const savedHash = Buffer.from(pending.otpHash, "hex");
    const matches = suppliedHash.length === savedHash.length &&
      timingSafeEqual(suppliedHash, savedHash);
    if (!matches) {
      const attemptsRemaining = Math.max(0, SIGNUP_OTP_MAX_ATTEMPTS - pending.attempts);
      return res.status(attemptsRemaining ? 400 : 429).json({
        message: attemptsRemaining
          ? "The code is incorrect."
          : "Too many incorrect codes. Start signup again.",
        attemptsRemaining,
      });
    }

    const user = await User.create({
      username: pending.username,
      displayName: pending.name,
      email: pending.email,
      password: pending.passwordHash,
      avatarColor: AVATAR_COLORS[randomInt(0, AVATAR_COLORS.length)],
      emailVerified: true,
      isEmailVerified: true,
    });
    await PendingSignup.deleteOne({ _id: pending._id });

    res.status(201).json({ token: createToken(user._id), user: toPublicUser(user) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "That username or email is already taken. Please start signup again." });
    }
    console.error("Could not verify signup code:", error.message);
    res.status(500).json({ message: "Could not verify the code. Please try again." });
  }
};

export const blockDirectRegistration = (req, res) =>
  res.status(410).json({
    message: "Direct registration is disabled. Use /api/auth/register/request-otp and /api/auth/register/verify-otp.",
  });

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
