<<<<<<< HEAD
export function localDateKey(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function localTime(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("hour")}:${get("minute")}`;
}

export function dueSlots(postTimes, timezone, date = new Date()) {
  const now = localTime(timezone, date);
  return postTimes.filter((slot) => slot <= now);
}

export function randomDailySlots(windowStart, windowEnd, minGapMinutes = 240, random = Math.random) {
  const toMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const start = toMinutes(windowStart);
  const end = toMinutes(windowEnd);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start ||
      !Number.isInteger(minGapMinutes) || minGapMinutes < 1 || end - start < minGapMinutes) {
    throw new Error("A valid posting window and minimum gap are required to choose two daily slots.");
  }
  const first = start + Math.floor(random() * (end - start - minGapMinutes + 1));
  const second = first + minGapMinutes + Math.floor(random() * (end - first - minGapMinutes + 1));
  return [toTime(first), toTime(second)];
}

export function resetStateForDate(state, date) {
  const contentCursor = Number.isSafeInteger(state?.contentCursor) && state.contentCursor >= 0
    ? state.contentCursor
    : 0;
  if (state?.date === date) {
    return {
      ...state,
      key: state.key || "daily-posts",
      contentCursor,
      postedSlots: state.postedSlots || [],
      scheduledSlots: state.scheduledSlots || [],
      postIds: state.postIds || [],
    };
  }
  return {
    key: state?.key || "daily-posts",
    date,
    contentCursor,
    postedSlots: [],
    scheduledSlots: [],
    postIds: [],
  };
}

export function accountIndexForSlot(slot, postTimes, accountCount = postTimes.length) {
  if (accountCount < 1) throw new Error("At least one bot account is required.");
  const slotIndex = postTimes.indexOf(slot);
  return slotIndex < 0 ? -1 : slotIndex % accountCount;
}

export function nextUnpostedSlot(postTimes, postedSlots) {
  return postTimes.find((slot) => !postedSlots.includes(slot)) || null;
}
=======
export function localDateKey(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function localTime(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("hour")}:${get("minute")}`;
}

export function dueSlots(postTimes, timezone, date = new Date()) {
  const now = localTime(timezone, date);
  return postTimes.filter((slot) => slot <= now);
}

export function randomDailySlots(windowStart, windowEnd, minGapMinutes = 240, random = Math.random) {
  const toMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const start = toMinutes(windowStart);
  const end = toMinutes(windowEnd);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start ||
      !Number.isInteger(minGapMinutes) || minGapMinutes < 1 || end - start < minGapMinutes) {
    throw new Error("A valid posting window and minimum gap are required to choose two daily slots.");
  }
  const first = start + Math.floor(random() * (end - start - minGapMinutes + 1));
  const second = first + minGapMinutes + Math.floor(random() * (end - first - minGapMinutes + 1));
  return [toTime(first), toTime(second)];
}

export function resetStateForDate(state, date) {
  const contentCursor = Number.isSafeInteger(state?.contentCursor) && state.contentCursor >= 0
    ? state.contentCursor
    : 0;
  if (state?.date === date) {
    return {
      ...state,
      key: state.key || "daily-posts",
      contentCursor,
      postedSlots: state.postedSlots || [],
      scheduledSlots: state.scheduledSlots || [],
      postIds: state.postIds || [],
    };
  }
  return {
    key: state?.key || "daily-posts",
    date,
    contentCursor,
    postedSlots: [],
    scheduledSlots: [],
    postIds: [],
  };
}

export function accountIndexForSlot(slot, postTimes, accountCount = postTimes.length) {
  if (accountCount < 1) throw new Error("At least one bot account is required.");
  const slotIndex = postTimes.indexOf(slot);
  return slotIndex < 0 ? -1 : slotIndex % accountCount;
}

export function nextUnpostedSlot(postTimes, postedSlots) {
  return postTimes.find((slot) => !postedSlots.includes(slot)) || null;
}

>>>>>>> 94b47098294eb4dfb99ea99beb7cce459b02a5fe
