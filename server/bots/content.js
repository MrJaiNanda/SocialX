import { createHash } from "node:crypto";

export const DEFAULT_TOPICS = [
  "AI workflows",
  "digital privacy",
  "creative practice",
  "open-source software",
  "accessible design",
  "online communities",
  "software testing",
  "personal productivity",
  "learning in public",
  "responsible technology",
  "developer experience",
  "digital wellbeing",
];

const angles = [
  "decide which trade-off matters before choosing a tool.",
  "test one small change and keep it only if it reduces friction.",
  "check whether the approach works for people with different abilities and devices.",
  "set a clear boundary for what should remain private or human-led.",
  "agree on the shared goal before debating which tool to use.",
  "test how someone can recover when the process does not work.",
  "remove an unnecessary step before adding another layer.",
  "explain one real example to a beginner and notice where it becomes unclear.",
];

const formats = [
  (topic, idea) => `For ${topic}, ${idea}`,
  (topic, idea) => `A prompt about ${topic}: ${idea} What would you try first?`,
  (topic, idea) => `A mini-check for ${topic}: ${idea} Then ask who benefits.`,
  (topic, idea) => `Design note — ${topic}: ${idea} Keep the goal clearer than the tool.`,
  (topic, idea) => `A reflection on ${topic}: ${idea} Does the process feel simpler?`,
  (topic, idea) => `Try this with ${topic}: ${idea} Share one thing you would change.`,
];

const openings = [
  "A small idea:",
  "Worth a pause:",
  "For your next conversation:",
  "A practical prompt:",
];

const closings = [
  "What would you add?",
  "What would you simplify?",
  "How would you test that?",
  "Which part deserves more care?",
];

const NEAR_DUPLICATE_THRESHOLD = 0.8;

export function composePost(cursor, topics = DEFAULT_TOPICS) {
  if (!Number.isSafeInteger(cursor) || cursor < 0) {
    throw new Error("Post cursor must be a non-negative safe integer.");
  }
  if (!Array.isArray(topics) || topics.length === 0) {
    throw new Error("At least one post topic is required.");
  }

  const topicIndex = Math.floor(cursor / angles.length) % topics.length;
  const angleIndex = cursor % angles.length;
  const formatIndex = Math.floor(cursor / (angles.length * topics.length)) % formats.length;
  const openingIndex = Math.floor(cursor / (angles.length * topics.length * formats.length)) % openings.length;
  const closingIndex = Math.floor(
    cursor / (angles.length * topics.length * formats.length * openings.length)
  ) % closings.length;
  const topic = topics[topicIndex];
  const text = `${openings[openingIndex]} ${formats[formatIndex](topic, angles[angleIndex])} ${closings[closingIndex]}`;

  return validatePostLength(text);
}

export function validatePostLength(text) {
  if (typeof text !== "string") throw new Error("Post text must be a string.");
  if (text.length > 500) {
    throw new Error(`Composed post is ${text.length} characters; the limit is 500.`);
  }
  return text;
}

export function hashPost(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function wordBigrams(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const bigrams = new Set();
  for (let index = 0; index < words.length - 1; index += 1) {
    bigrams.add(`${words[index]} ${words[index + 1]}`);
  }
  return bigrams;
}

export function isNearDuplicate(candidate, recentPosts) {
  const candidateBigrams = wordBigrams(candidate);
  if (candidateBigrams.size === 0) return false;

  return recentPosts.some((post) => {
    const recentBigrams = wordBigrams(typeof post === "string" ? post : post.text || "");
    if (recentBigrams.size === 0) return false;
    let shared = 0;
    for (const bigram of candidateBigrams) {
      if (recentBigrams.has(bigram)) shared += 1;
    }
    return shared / Math.min(candidateBigrams.size, recentBigrams.size) >= NEAR_DUPLICATE_THRESHOLD;
  });
}
