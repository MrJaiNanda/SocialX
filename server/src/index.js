import express from "express";
import { createServer } from "http";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import postRoutes from "./routes/postRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import gifRoutes from "./routes/gifRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import { initializeSocket } from "./socket/index.js";
import mongoose from "mongoose";
import { migrateConversationPairs } from "./services/conversationPairMigration.js";

// Load .env from the server/ folder explicitly. Without an explicit path,
// dotenv only looks in process.cwd() — the folder you happened to run the
// command from — which silently finds nothing if you start the server from
// anywhere else (the project root, a process manager, etc).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

if (!process.env.MONGO_URI) {
  console.error(
    "MONGO_URI is not set. Make sure server/.env exists (copy server/.env.example to server/.env and fill it in)."
  );
  process.exit(1);
}

const app = express();
app.set("trust proxy", 1);
const httpServer = createServer(app);

// --- Middleware ---
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "5mb" }));

// --- Routes ---
app.use("/api/auth", authRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/users", userRoutes);
app.use("/api/gifs", gifRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/chats", chatRoutes);
app.use("/api/reports", reportRoutes);

// Simple health check, useful to confirm the server is running
app.get("/api/health", (req, res) => res.json({ status: "ok" }));

// Catch-all for unknown routing VERY IMPORTANT FOR UNKNOWN ROUTING
app.use((req, res) => res.status(404).json({ message: "Route not found." }));

const PORT = process.env.PORT || 5000;

connectDB().then(async () => {
  try {
    const result = await migrateConversationPairs(
      mongoose.connection.collection("conversations"), { onlyLegacy: true }
    );
    if (result.migrated) console.info("Legacy conversation index migration completed.");
  } catch (error) {
    console.error("Conversation index migration failed:", error.message);
  }
  initializeSocket(httpServer);
  httpServer.listen(PORT, () => console.log(`SocialX API running on http://localhost:${PORT}`));
});
