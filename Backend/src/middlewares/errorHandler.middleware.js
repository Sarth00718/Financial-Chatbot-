import logger from "../services/logger.service.js";
import { ApiError } from "../utils/ApiError.js";
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let statusCode = 500,
    message = "Service temporarily unavailable",
    errors = [];
  if (err instanceof ApiError && err.statusCode < 500) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err.code === 11000) {
    statusCode = 409;
    message = "Duplicate entry";
  } else if (err.status === 413 || err.code === "LIMIT_FILE_SIZE") {
    statusCode = 413;
    message = "Payload too large";
  } else if (
    err.name === "MulterError" ||
    err.name === "ValidationError" ||
    err.name === "CastError" ||
    err.status === 400
  ) {
    statusCode = 400;
    message = "Invalid request";
  } else if (err.isAxiosError || err.statusCode === 502) {
    statusCode = 502;
    message = "Upstream service unavailable";
  } else if (err.statusCode === 503) statusCode = 503;
  if (statusCode >= 500)
    logger.error("Request failed", { method: req.method, statusCode });
  res.status(statusCode).json({ success: false, statusCode, message, errors });
}
