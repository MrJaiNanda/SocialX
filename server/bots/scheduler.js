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

export function resetStateForDate(state, date) {
  if (state?.date === date) return state;
  return {
    key: state?.key || "daily-posts",
    date,
    postedSlots: [],
    postIds: [],
  };
}

export function accountIndexForSlot(slot, postTimes) {
  return postTimes.indexOf(slot);
}
