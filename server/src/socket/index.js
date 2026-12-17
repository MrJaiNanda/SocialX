import { Server } from "socket.io";
import mongoose from "mongoose";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import { verifyAuthToken } from "../middleware/auth.js";

const connectedUsers = new Map();
let io;

const getAllowedOrigins = () => {
  const configuredOrigins = [process.env.CLIENT_URL, process.env.CLIENT_URLS]
    .filter(Boolean)
    .flatMap((value) => value.split(","))
    .map((value) => {
      try {
        return new URL(value.trim()).origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  return [...new Set([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://mrjainanda.github.io",
    ...configuredOrigins,
  ])];
};

const userRoom = (userId) => `user:${userId}`;
const conversationRoom = (conversationId) => `conv:${conversationId}`;

const notifyContacts = (contactIds, userId, online) => {
  for (const contactId of contactIds) {
    io.to(userRoom(contactId)).emit("presence:update", { userId, online });
  }
};

export const initializeSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      return next(new Error("Authentication required."));
    }

    try {
      const decoded = verifyAuthToken(token);
      if (!decoded.userId || !mongoose.isValidObjectId(decoded.userId)) {
        return next(new Error("Invalid authentication token."));
      }
      socket.data.userId = decoded.userId;
      next();
    } catch {
      next(new Error("Invalid or expired session."));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.userId;
    try {
      const user = await User.findById(userId).select("following blockedUsers");
      if (!user) {
        socket.disconnect(true);
        return;
      }

      const contacts = await User.find({
        _id: { $in: user.following, $nin: user.blockedUsers },
        following: user._id,
        blockedUsers: { $ne: user._id },
      }).select("_id");
      const contactIds = contacts.map((contact) => contact._id.toString());

      const connectedIds = connectedUsers.get(userId) || new Set();
      const wasOnline = connectedIds.size > 0;
      connectedIds.add(socket.id);
      connectedUsers.set(userId, connectedIds);
      socket.on("disconnect", () => {
        const activeIds = connectedUsers.get(userId);
        if (!activeIds) return;
        activeIds.delete(socket.id);
        if (activeIds.size === 0) {
          connectedUsers.delete(userId);
          notifyContacts(socket.data.contactIds || [], userId, false);
        }
      });
      await socket.join(userRoom(userId));

      socket.data.contactIds = contactIds;
      socket.emit("presence:snapshot", {
        userIds: contactIds.filter((contactId) => connectedUsers.has(contactId)),
      });

      if (!wasOnline) notifyContacts(contactIds, userId, true);

      socket.on("conversation:join", async (conversationId) => {
        if (typeof conversationId !== "string" || !mongoose.isValidObjectId(conversationId)) return;
        try {
          const conversation = await Conversation.exists({
            _id: conversationId,
            participants: userId,
          });
          if (conversation) await socket.join(conversationRoom(conversationId));
        } catch (error) {
          console.error("Could not verify socket conversation membership:", error.message);
        }
      });

      socket.on("conversation:leave", (conversationId) => {
        if (typeof conversationId === "string" && mongoose.isValidObjectId(conversationId)) {
          void socket.leave(conversationRoom(conversationId));
        }
      });

      const typingTimes = new Map();
      const handleTyping = (eventName) => (conversationId) => {
        if (
          typeof conversationId !== "string" ||
          !mongoose.isValidObjectId(conversationId) ||
          !socket.rooms.has(conversationRoom(conversationId))
        ) return;
        const now = Date.now();
        const key = `${eventName}:${conversationId}`;
        if (now - (typingTimes.get(key) || 0) < 700) return;
        typingTimes.set(key, now);
        socket.to(conversationRoom(conversationId)).emit(eventName, {
          conversationId,
          userId,
        });
      };
      socket.on("typing:start", handleTyping("typing:start"));
      socket.on("typing:stop", handleTyping("typing:stop"));

    } catch (error) {
      console.error("Could not initialize SocialX socket connection:", error.message);
      socket.disconnect(true);
    }
  });

  return io;
};

export const emitToUser = (userId, event, payload) => {
  if (!io || !userId) return false;
  io.to(userRoom(userId.toString())).emit(event, payload);
  return true;
};
