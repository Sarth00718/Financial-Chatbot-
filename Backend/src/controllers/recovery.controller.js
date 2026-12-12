import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { User } from "../models/User.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ApiError } from "../utils/ApiError.js";
import { sendPasswordResetEmail } from "../services/email.service.js";
import { changePasswordSchema } from "../validators/auth.validator.js";
import { clearAuthCookies } from "../utils/jwt.js";

const mailReady = () =>
  !!(
    process.env.FRONTEND_URL &&
    process.env.EMAIL_HOST &&
    process.env.EMAIL_USER &&
    process.env.EMAIL_PASS
  );
const digest = (t) => createHash("sha256").update(t).digest("hex");
export const options = (req, res) =>
  res.json(
    new ApiResponse(
      200,
      {
        google: !!(
          process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ),
        recovery: mailReady(),
      },
      "Sign-in options",
    ),
  );
export const forgot = asyncHandler(async (req, res) => {
  if (!mailReady()) throw new ApiError(503, "Email unavailable");
  if (typeof req.body.email !== "string")
    throw new ApiError(400, "Email required");
  const token = randomBytes(32).toString("hex");
  const user = await User.findOneAndUpdate(
    {
      email: req.body.email.trim().toLowerCase(),
      authProvider: { $ne: "google" },
      isActive: true,
    },
    { resetHash: digest(token), resetExpires: new Date(Date.now() + 1800000) },
  );
  if (user)
    sendPasswordResetEmail(user.email, user.name, token).catch(() =>
      console.error("Recovery email unavailable"),
    );
  res.json(new ApiResponse(200, {}, "Request received"));
});
export const reset = asyncHandler(async (req, res) => {
  const { token, newPassword, confirmPassword } = req.body;
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token) ||
    !changePasswordSchema.safeParse({
      body: { currentPassword: "unused", newPassword, confirmPassword },
    }).success
  )
    throw new ApiError(400, "Invalid reset");
  const filter = {
    resetHash: digest(token),
    resetExpires: { $gt: new Date() },
    isActive: true,
  };
  if (!(await User.exists(filter))) throw new ApiError(400, "Invalid reset");
  const password = await bcrypt.hash(newPassword, 12);
  const result = await User.updateOne(filter, {
    $set: { password },
    $unset: { resetHash: 1, resetExpires: 1, refreshToken: 1 },
  });
  if (!result.modifiedCount) throw new ApiError(400, "Expired link");
  clearAuthCookies(res);
  res.json(new ApiResponse(200, {}, "Password changed"));
});
