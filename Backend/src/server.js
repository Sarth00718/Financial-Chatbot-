import mongoose from "mongoose";
import { allowedOrigins } from "./app.js";
/**
 * Server Entry Point
 * Starts the Express server with Socket.IO support
 */

import http from "http";
import { Server } from "socket.io";
import { app } from "./app.js";
import connectDatabase from "./config/database.js";
import { handleSocketChatMessage } from "./controllers/socket.controller.js";
import { verifyAccessToken, matchesSession } from "./utils/jwt.js";
import { Conversation } from "./models/Conversation.model.js";
import { User } from "./models/User.model.js";
import logger from "./services/logger.service.js";

// Load environment variables

// Configuration
const PORT = process.env.PORT || 8000;
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  maxHttpBufferSize: 131072,
  cors: { origin: allowedOrigins, credentials: true },
  allowRequest(req, cb) {
    cb(
      null,
      !req.headers.origin || allowedOrigins.includes(req.headers.origin),
    );
  },
});
app.set("io", io);

const parseCookies = (cookieHeader = "") =>
  Object.fromEntries(
    cookieHeader
      .split(";")
      .map((cookie) => cookie.trim().split("="))
      .map(([name, ...value]) => [name, decodeURIComponent(value.join("="))]),
  );

/**
 * Socket.IO Authentication Middleware
 * Verifies access token from cookies or Authorization header
 */
io.use(async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(" ")[1] ||
      parseCookies(socket.handshake.headers?.cookie || "").accessToken;

    if (!token) {
      return next(new Error("Authentication required"));
    }

    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.userId).select("+refreshToken");

    if (!matchesSession(decoded, user)) {
      return next(new Error("User not found"));
    }

    if (!user.isActive) {
      return next(new Error("User account is deactivated"));
    }

    socket.expiry = decoded.exp;
    socket.session = decoded.session;
    socket.user = {
      id: user._id.toString(),
      role: user.role,
      email: user.email,
      name: user.name,
    };

    next();
  } catch (err) {
    next(new Error("Socket authentication failed"));
  }
});

/**
 * Socket.IO Connection Handler
 */
io.on("connection", (socket) => {
  const timer = setTimeout(
    () => socket.disconnect(true),
    Math.max(0, socket.expiry * 1000 - Date.now()),
  );
  socket.once("disconnect", () => clearTimeout(timer));

  /**
   * Join Conversation Room
   * Allows user to receive real-time updates for a specific conversation
   */
  socket.on("joinConversation", async (conversationId) => {
    if (
      typeof conversationId !== "string" ||
      !/^[a-f0-9]{24}$/i.test(conversationId)
    )
      return;
    if (
      !(await Conversation.exists({
        _id: conversationId,
        user: socket.user.id,
      }).catch(() => false))
    )
      return;
    socket.join(conversationId);
  });

  /**
   * Leave Conversation Room
   */
  socket.on("leaveConversation", (conversationId) => {
    socket.leave(conversationId);
  });

  /**
   * Send Message
   * Handle incoming chat messages
   */
  socket.on("sendMessage", (data) => {
    handleSocketChatMessage(socket, data);
  });
});

/**
 * Start Server
 * Connect to database and start listening for requests
 */

const env = process.env;
if (
  !env.JWT_ACCESS_SECRET ||
  !env.JWT_REFRESH_SECRET ||
  env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET ||
  !env.WEBHOOK_SECRET ||
  !env.PYTHON_SERVICE_URL ||
  !env.MONGODB_URI ||
  (env.NODE_ENV === "production" &&
    (!allowedOrigins.length ||
      env.COOKIE_SECURE === "false" ||
      [env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET, env.WEBHOOK_SECRET].some(
        (v) => v.length < 32,
      )))
) {
  logger.error("Missing or unsafe service configuration. See README.");
  process.exit(1);
}
try {
  await connectDatabase();
  httpServer.listen(
    PORT,
    env.NODE_ENV === "test" ? "127.0.0.1" : undefined,
    () => logger.info("FinChat API listening", { port: PORT }),
  );
} catch {
  logger.error("Database connection failed");
  process.exit(1);
}
function shutdown() {
  io.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 15000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
