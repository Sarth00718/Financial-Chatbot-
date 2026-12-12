import express from "express";
import {
  register,
  login,
  logout,
  getProfile,
  updateProfile,
  changePassword,
  refreshAccessToken,
  googleOAuthRedirect,
  googleOAuthCallback,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  updateProfileSchema,
} from "../validators/auth.validator.js";
import { options, forgot, reset } from "../controllers/recovery.controller.js";
import {
  authLimiter,
  passwordResetLimiter,
} from "../middlewares/rateLimiter.middleware.js";

const router = express.Router();

// Public routes with rate limiting
router.get("/options", options);
router.post("/forgot-password", passwordResetLimiter, forgot);
router.post("/reset-password", authLimiter, reset);
router.get("/google", googleOAuthRedirect);
router.get("/google/callback", googleOAuthCallback);
router.post("/register", authLimiter, validate(registerSchema), register);
router.post("/login", authLimiter, validate(loginSchema), login);
router.post("/refresh", refreshAccessToken);

// Protected routes (require authentication)
router.use(authenticate); // All routes below require authentication

router.post("/logout", logout);
router.get("/me", getProfile);
router.patch("/profile", validate(updateProfileSchema), updateProfile);
router.post("/change-password", validate(changePasswordSchema), changePassword);

export default router;
