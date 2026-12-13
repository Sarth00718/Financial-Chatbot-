/**
 * Document Controller
 * Handles document upload and processing
 */

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Document } from "../models/Document.model.js";
import { Conversation } from "../models/Conversation.model.js";

import axios from "axios";
import mongoose from "mongoose";
import path from "node:path";
import fs from "node:fs/promises";
import { ALLOWED_FILE_TYPES, UPLOADS_DIR } from "../config/constants.js";
import logger from "../services/logger.service.js";

/**
 * Upload documents to a conversation
 * POST /api/v1/documents/upload
 */

import { randomUUID, createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { aiOptions, removeFiles } from "../services/ai.service.js";
async function fingerprint(file) {
  const hash = createHash("sha256");
  let first;
  for await (const chunk of createReadStream(file.path)) {
    first ??= chunk;
    hash.update(chunk);
  }
  const ext = path.extname(file.originalname).toLowerCase();
  const magic = {
    ".pdf": "25504446",
    ".png": "89504e470d0a1a0a",
    ".jpg": "ffd8ff",
    ".jpeg": "ffd8ff",
    ".xls": "d0cf11e0a1b11ae1",
    ".xlsx": "504b0304",
  }[ext];
  if (
    !first ||
    (magic
      ? !first.subarray(0, 8).toString("hex").startsWith(magic)
      : first.includes(0)) ||
    file.originalname.length > 200 ||
    /[\\/:*?"<>|\x00-\x1f]/.test(file.originalname)
  )
    throw new ApiError(400, "Invalid file content or name");
  return hash.digest("hex");
}
export const uploadDocuments = asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (!files.length) throw new ApiError(400, "No files uploaded");
  const { conversationId } = req.body;
  const created = [];
  let linked = false;
  try {
    if (!mongoose.isObjectIdOrHexString(conversationId))
      throw new ApiError(400, "Invalid conversation");
    const owner = { _id: conversationId, user: req.user._id };
    if (!(await Conversation.exists(owner)))
      throw new ApiError(404, "Conversation unavailable");
    for (const file of files) {
      const contentHash = await fingerprint(file);
      created.push(
        await Document.create({
          conversation: conversationId,
          fileName: file.originalname,
          fileSize: file.size,
          filePath: file.path,
          fileType: file.mimetype,
          status: "processing",
          vectorNamespace: "doc-" + randomUUID(),
          contentHash,
        }),
      );
    }
    const add = { $each: created.map((d) => d._id) };
    const update = await Conversation.updateOne(owner, {
      $addToSet: { documents: add, sourceIds: add },
    });
    if (!update.matchedCount)
      throw new ApiError(409, "Conversation unavailable");
    linked = true;
    for (const doc of created) processDocument(doc);
    res.status(201).json(
      new ApiResponse(
        201,
        created.map(({ _id, fileName, status, fileSize, fileType }) => ({
          _id,
          fileName,
          status,
          fileSize,
          fileType,
        })),
      ),
    );
  } finally {
    if (!linked) {
      if (created.length)
        await Document.deleteMany({ _id: { $in: created.map((d) => d._id) } });
      await Promise.all(
        files.map((f) =>
          fs.unlink(f.path).catch(() => logger.warn("Upload cleanup failed")),
        ),
      );
    }
  }
});
export const updateDocumentStatus = asyncHandler(async (req, res) => {
  const { documentId } = req.params;
  const { status, errorMessage, stage, pageCount } = req.body;
  if (
    status === "processing" &&
    ["extracting", "embedding", "indexing", "ocr", "tables"].includes(stage)
  ) {
    const change = await Document.updateOne(
      { _id: documentId, status: "processing" },
      { $set: { stage } },
    );
    if (!change.matchedCount) throw new ApiError(409, "Inactive job");
    return res.json({ success: true });
  }

  // Validate status
  if (!["processed", "failed"].includes(status)) {
    throw new ApiError(400, "Invalid status. Must be 'processed' or 'failed'");
  }

  // Update document status
  const document = await Document.findOneAndUpdate(
    { _id: documentId, status: "processing" },
    {
      $set: {
        status: status,
        stage: null,
        ...(Number.isSafeInteger(pageCount) && pageCount > 0
          ? { pageCount }
          : {}),
        errorMessage: errorMessage || null,
      },
    },
    { returnDocument: "after" },
  );

  if (!document) {
    throw new ApiError(404, "Document not found");
  }

  req.app
    .get("io")
    ?.to(String(document.conversation))
    .emit("documentStatusUpdated", {
      documentId,
      status,
      fileName: document.fileName,
    });
  res.json(new ApiResponse(200, { status }));
});
export const getConversationDocuments = asyncHandler(async (req, res) => {
  const { conversationId } = req.params;

  // Validate conversation ID
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }

  // Verify conversation exists and belongs to user
  const conversation = await Conversation.findOne({
    _id: conversationId,
    user: req.user._id,
  });

  if (!conversation) {
    throw new ApiError(404, "Conversation not found");
  }

  // Get all documents
  const documents = await Document.find({ conversation: conversationId })
    .select("fileName fileType status errorMessage createdAt")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new ApiResponse(200, documents, "Documents retrieved successfully"));
});

/**
 * Delete a document
 * DELETE /api/v1/documents/:documentId
 */
export const deleteDocument = asyncHandler(async (req, res) => {
  await removeFiles(req.user._id, [await owned(req)]);
  res.json(new ApiResponse(200, {}));
});
function processDocument(doc) {
  axios
    .post(
      `${process.env.PYTHON_SERVICE_URL}/process-document`,
      {
        documentId: String(doc._id),
        filePath: doc.filePath,
        fileName: doc.fileName,
        vectorNamespace: doc.vectorNamespace,
      },
      aiOptions({ timeout: 30000 }),
    )
    .catch(async () => {
      await Document.updateOne(
        { _id: doc._id, status: "processing" },
        { $set: { status: "failed", stage: null } },
      ).catch(() => logger.error("Processing status unavailable"));
    });
}
const fields =
  "fileName fileType fileSize conversation status stage pageCount lastAnalyzed createdAt vectorNamespace";
export const listDocuments = asyncHandler(async (req, res) => {
  const ids = await Conversation.distinct("_id", { user: req.user._id });
  await Document.updateMany(
    {
      conversation: { $in: ids },
      $or: [{ status: "processing" }, { stage: "deleting" }],
      updatedAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) },
    },
    { $set: { status: "failed", stage: "timeout" } },
  );
  const files = await Document.find({ conversation: { $in: ids } })
    .select(fields)
    .sort({ createdAt: -1 })
    .lean();
  return res.json(new ApiResponse(200, files, "Library"));
});
async function owned(req) {
  const id = req.params.documentId;
  if (!mongoose.isObjectIdOrHexString(id))
    throw new ApiError(400, "Invalid file");
  const doc = await Document.findById(id);
  if (
    !doc ||
    !(await Conversation.exists({ _id: doc.conversation, user: req.user._id }))
  )
    throw new ApiError(404, "File not found");
  return doc;
}
export const download = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  let file;
  try {
    file = await fs.realpath(doc.filePath);
  } catch {
    throw new ApiError(404, "Original unavailable");
  }
  if (path.dirname(file) !== (await fs.realpath(UPLOADS_DIR)))
    throw new ApiError(404, "Original unavailable");
  res.set("Cache-Control", "private, no-store");
  res.download(file, doc.fileName);
});
export const rename = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  const name = req.body.fileName;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 200 ||
    /[\\/:*?"<>|\x00-\x1f]/.test(name) ||
    path.extname(name) !== path.extname(doc.fileName)
  )
    throw new ApiError(400, "Invalid file name");
  doc.fileName = name;
  await doc.save();
  res.json(new ApiResponse(200, { fileName: name }, "Renamed"));
});
export const retry = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  if (!ALLOWED_FILE_TYPES[path.extname(doc.fileName).toLowerCase()])
    throw new ApiError(400, "This file format is no longer supported.");
  const next = await Document.findOneAndUpdate(
    {
      _id: doc._id,
      status: { $in: req.body?.reindex === true ? ["processed"] : ["failed"] },
      stage: { $ne: "deleting" },
    },
    { $set: { status: "processing", stage: null, errorMessage: null } },
    { returnDocument: "after" },
  );
  if (!next) throw new ApiError(409, "File not ready to retry");
  processDocument(next);
  res.json(new ApiResponse(200, { status: "processing" }, "Retry started"));
});
