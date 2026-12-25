import dotenv from "dotenv";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

export function loadConfig() {
  const postTimes = (process.env.BOT_POST_TIMES || "09:00,12:00,15:00,18:00")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^\d{2}:\d{2}$/.test(value));

  if (postTimes.length !== 4) throw new Error("BOT_POST_TIMES must contain exactly four HH:MM times.");

  const config = {
    enabled: process.env.BOT_ENABLED === "true",
    dryRun: process.env.BOT_DRY_RUN !== "false",
    apiBaseUrl: (process.env.BOT_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, ""),
    timezone: process.env.BOT_TIMEZONE || "Asia/Kolkata",
    postTimes,
    username: process.env.BOT_USERNAME || "",
    email: process.env.BOT_EMAIL || "",
    password: process.env.BOT_PASSWORD || "",
  };

  if (!config.username || !config.email || !config.password) {
    throw new Error("BOT_USERNAME, BOT_EMAIL, and BOT_PASSWORD are required.");
  }
  return config;
}

export function validateLiveConfig(config) {
  if (/CHANGE_ME_/i.test(config.username) || /CHANGE_ME_/i.test(config.email) || /CHANGE_ME_/i.test(config.password)) {
    throw new Error("Replace all CHANGE_ME bot credentials before live bot operations.");
  }
}
