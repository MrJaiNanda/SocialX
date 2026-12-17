import rateLimit from "express-rate-limit";

const rateLimitResponse = {
  message: "Too many verification requests. Please wait before trying again.",
};

const createSignupOtpLimiter = (max, windowMs) => rateLimit({
  windowMs,
  limit: max,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: rateLimitResponse,
});

export const signupOtpRequestLimiter = createSignupOtpLimiter(5, 60 * 60 * 1000);
export const signupOtpVerifyLimiter = createSignupOtpLimiter(10, 15 * 60 * 1000);
