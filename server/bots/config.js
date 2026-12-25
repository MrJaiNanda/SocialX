import dotenv from "dotenv";
import { fileURLToPath } from "url";
import path from "path";
import { DEFAULT_TOPICS } from "./content.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

export function loadConfig() {
  const rawPostTimes = (process.env.BOT_POST_TIMES || "09:00,12:00,15:00,18:00")
    .split(",")
    .map((value) => value.trim());

  if (
    rawPostTimes.length !== 4 ||
    rawPostTimes.some((value) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) ||
    new Set(rawPostTimes).size !== rawPostTimes.length
  ) {
    throw new Error("BOT_POST_TIMES must contain four unique valid HH:MM times.");
  }

  const topics = process.env.BOT_TOPICS === undefined
    ? [...DEFAULT_TOPICS]
    : process.env.BOT_TOPICS.split(",").map((topic) => topic.trim());
  const topicKeys = topics.map((topic) => topic.toLowerCase());
  if (
    topics.length === 0 ||
    topics.some((topic) => !topic || topic.length > 80) ||
    new Set(topicKeys).size !== topics.length
  ) {
    throw new Error("BOT_TOPICS must contain unique, non-empty topics of at most 80 characters.");
  }

  let accounts;
  try {
    accounts = JSON.parse(process.env.BOT_ACCOUNTS_JSON || "[]");
  } catch {
    throw new Error("BOT_ACCOUNTS_JSON must be valid JSON.");
  }
  if (!Array.isArray(accounts) || accounts.length < 1 || accounts.length > 4) {
    throw new Error("BOT_ACCOUNTS_JSON must contain between one and four bot accounts.");
  }
  const usernames = new Set();
  const normalizedAccounts = [];
  for (const [index, account] of accounts.entries()) {
    const email = process.env[`BOT_ACCOUNT_${index + 1}_EMAIL`] || account?.email;
    const password = process.env[`BOT_ACCOUNT_${index + 1}_PASSWORD`] || account?.password;
    if (
      !account ||
      typeof account.username !== "string" ||
      !/^[a-zA-Z0-9_]{3,20}$/.test(account.username) ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      throw new Error("Each bot account needs a valid username, email, and password.");
    }
    const username = account.username.toLowerCase();
    if (usernames.has(username)) throw new Error("BOT_ACCOUNTS_JSON usernames must be unique.");
    usernames.add(username);
    normalizedAccounts.push({ ...account, username, email, password });
  }

  const config = {
    enabled: process.env.BOT_ENABLED === "true",
    dryRun: process.env.BOT_DRY_RUN !== "false",
    apiBaseUrl: (process.env.BOT_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, ""),
    timezone: process.env.BOT_TIMEZONE || "Asia/Kolkata",
    postTimes: rawPostTimes.sort(),
    topics,
    accounts: normalizedAccounts,
  };

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: config.timezone });
  } catch {
    throw new Error("BOT_TIMEZONE must be a valid IANA timezone.");
  }
  return config;
}

export function validateLiveConfig(config) {
  const incomplete = config.accounts.some((account) =>
    !account.email.trim() ||
    !account.password.trim() ||
    /CHANGE_ME_/i.test(account.username) ||
    /CHANGE_ME_/i.test(account.email) ||
    /CHANGE_ME_/i.test(account.password)
  );
  if (incomplete) {
    throw new Error("Replace all CHANGE_ME bot credentials before live bot operations.");
  }
}
