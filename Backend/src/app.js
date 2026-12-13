import "dotenv/config";
/**
 * Express Application Setup
 * Configures middleware and routes
 */

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { errorHandler } from "./middlewares/errorHandler.middleware.js";
import { requestLogger } from "./middlewares/requestLogger.middleware.js";
import { apiLimiter } from "./middlewares/rateLimiter.middleware.js";

// Import routes
import authRoutes from "./routes/auth.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import conversationRoutes from "./routes/conversation.routes.js";
import documentRoutes from "./routes/document.routes.js";
import messageRoutes from "./routes/message.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import enterpriseRoutes from "./routes/enterprise.routes.js";

// Get directory path (needed for ES modules)

// Create Express app
const app = express();

/**
 * Security Middleware
 * Helmet helps secure Express apps by setting various HTTP headers
 */
import mongoose from "mongoose";
import { ApiError } from "./utils/ApiError.js";
app.disable("x-powered-by");
app.use(helmet());
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 0));
app.use(cookieParser());
export const allowedOrigins = [
  ...(process.env.CORS_ORIGIN || "")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o && o !== "*"),
  ...(process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:5173", "http://127.0.0.1:5173"]),
];
app.use(
  cors({
    credentials: true,
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      cb(new ApiError(403, "Origin not allowed"));
    },
  }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    req.get("sec-fetch-site") === "cross-site" &&
    !req.get("origin") &&
    !["GET", "HEAD"].includes(req.method)
  )
    throw new ApiError(403, "Origin required");
  next();
});
app.use(apiLimiter);

/**
 * Body Parser Middleware
 * Parse JSON and URL-encoded request bodies
 */
app.use(express.json({ limit: "128kb" }));
app.use(express.urlencoded({ extended: false, limit: "128kb" }));

/**
 * Request Logger Middleware
 * Log all incoming requests
 */
if (process.env.NODE_ENV !== "test") {
  app.use(requestLogger);
}

/**
 * Static Files Middleware
 * Serve uploaded files
 */
// Uploaded financial documents are private; do not expose a public static directory.

/**
 * API Routes
 */
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/conversations", conversationRoutes);
app.use("/api/v1/documents", documentRoutes);
app.use("/api/v1/messages", messageRoutes);
app.use("/api/v1/analytics", analyticsRoutes);
app.use("/api/v1/enterprise", enterpriseRoutes);

/**
 * Health Check Endpoint
 * Used to verify server is running
 */
app.get("/api/v1/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    status: ready ? "OK" : "unavailable",
    message: "FinChatBot API is running",
    timestamp: new Date().toISOString(),
  });
});

/**
 * Root Endpoint
 */
app.get("/", (req, res) => {
  res.status(200).json({
    message: "Welcome to FinChatBot API",
    version: "3.0.0",
    documentation: "/api/v1/health",
  });
});

/**
 * 404 Handler
 * Catch all undefined routes
 */
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
    path: req.originalUrl,
  });
});

/**
 * Global Error Handler
 * Must be defined last
 */
app.use(errorHandler);

export { app };
