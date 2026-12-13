import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { User } from "../models/User.model.js";
import { verifyAccessToken, matchesSession } from "../utils/jwt.js";

export const authenticate = asyncHandler(async (req, res, next) => {
  const token =
    req.cookies?.accessToken ||
    req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, "Sign in required");
  }
  const user = await User.findById(decoded.userId).select("+refreshToken");
  if (!matchesSession(decoded, user))
    throw new ApiError(401, "Session expired");
  if (!user.isActive) throw new ApiError(403, "Account disabled");
  req.user = user;
  next();
});
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      throw new ApiError(401, "Authentication required");
    }

    if (!roles.includes(req.user.role)) {
      throw new ApiError(
        403,
        `Access denied. Required role: ${roles.join(" or ")}`,
      );
    }

    next();
  };
};
