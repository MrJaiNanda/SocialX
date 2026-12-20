const postTypes = new Set(["like", "comment", "reply"]);

export function groupActivity(items) {
  const groups = [];
  const byKey = new Map();
  for (const item of items) {
    const date = new Date(item.createdAt);
    const day = [date.getFullYear(), date.getMonth(), date.getDate()].join("-");
    const target = postTypes.has(item.type) ? item.post?._id
      : item.type === "follow" ? "follow" : null;
    const key = target && item.actor?._id ? [item.type, target, day].join(":") : null;
    let group = key ? byKey.get(key) : null;
    if (!group) {
      group = { items: [], actors: [] };
      groups.push(group);
      if (key) byKey.set(key, group);
    }
    group.items.push(item);
    if (item.actor?._id && !group.actors.some((actor) => String(actor._id) === String(item.actor._id))) {
      group.actors.push(item.actor);
    }
  }
  return groups;
}
