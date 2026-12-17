import User from "../models/User.js";

export const getVisibilityRestrictions = async (viewerId) => {
  const [viewer, blockers] = await Promise.all([
    User.findById(viewerId).select("blockedUsers mutedUsers"),
    User.find({ blockedUsers: viewerId }).select("_id"),
  ]);
  if (!viewer) return null;

  const blockedIds = new Set([
    ...viewer.blockedUsers.map((id) => id.toString()),
    ...blockers.map((user) => user._id.toString()),
  ]);
  return {
    blockedIds: [...blockedIds],
    mutedIds: viewer.mutedUsers.map((id) => id.toString()),
    hiddenIds: [...new Set([...blockedIds, ...viewer.mutedUsers.map((id) => id.toString())])],
  };
};

export const usersAreBlocked = async (firstId, secondId) => {
  const [firstBlocksSecond, secondBlocksFirst] = await Promise.all([
    User.exists({ _id: firstId, blockedUsers: secondId }),
    User.exists({ _id: secondId, blockedUsers: firstId }),
  ]);
  return Boolean(firstBlocksSecond || secondBlocksFirst);
};

export const filterBlockedComments = (posts, blockedIds) => {
  const blocked = new Set(blockedIds);
  return posts.map((post) => {
    const data = post.toObject ? post.toObject() : { ...post };
    data.comments = (data.comments || []).filter((comment) => {
      const authorId = comment.user?._id || comment.user;
      return !authorId || !blocked.has(authorId.toString());
    });
    return data;
  });
};
