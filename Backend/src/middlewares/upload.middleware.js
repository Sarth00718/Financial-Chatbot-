import { randomUUID } from "node:crypto";
import multer from "multer";
import path from "node:path";
import { ApiError } from "../utils/ApiError.js";
import {
  ALLOWED_FILE_TYPES,
  MAX_FILE_SIZE,
  MAX_FILES_PER_UPLOAD,
  UPLOADS_DIR,
} from "../config/constants.js";

const storage = multer.diskStorage({
  destination: UPLOADS_DIR,
  filename: (req, file, cb) => {
    cb(null, randomUUID() + path.extname(file.originalname).toLowerCase());
  },
});

/**
 * File filter to validate file types
 */
const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_FILE_TYPES[extension]?.includes(file.mimetype)) {
    return cb(null, true);
  }
  cb(
    new ApiError(
      400,
      "Upload a PDF, Excel (XLSX, XLS), CSV, TXT, PNG or JPEG file.",
    ),
    false,
  );
};

export const uploadMultiple = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES_PER_UPLOAD,
    fields: 1,
    fieldSize: 128,
    parts: 12,
  },
  fileFilter,
}).array("documents", MAX_FILES_PER_UPLOAD);
