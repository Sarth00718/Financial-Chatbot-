/**
 * Document Controller
 * Handles document upload and processing
 */

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Document } from "../models/Document.model.js";
import { Conversation } from "../models/Conversation.model.js";
import { Message } from "../models/Message.model.js";
import { v4 as uuidv4 } from "uuid";
import axios from "axios";
import mongoose from "mongoose";
import path from "node:path";
import fs from "node:fs/promises";
import { ALLOWED_FILE_TYPES, UPLOADS_DIR } from "../config/constants.js";
import logger from "../utils/logger.js";

/**
 * Upload documents to a conversation
 * POST /api/v1/documents/upload
 */
export const uploadDocuments = asyncHandler(async (req, res) => {
  const { conversationId } = req.body;
  const files = req.files;

  // Validate input
  if (!files || files.length === 0) {
    throw new ApiError(400, "No files uploaded");
  }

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

  // Process each uploaded file
  const uploadedDocuments = [];

  for (const file of files) {
    // Create document record
    const document = await Document.create({
      conversation: conversationId,
      fileName: file.originalname,
      fileSize: file.size,
      filePath: file.path, // Store full path for Python service access
      fileType: file.mimetype,
      status: "processing",
      vectorNamespace: `doc-${uuidv4()}`, // Unique namespace for vector storage
    });

    // Create system message to notify user
    await Message.create({
      conversation: conversationId,
      role: "system",
      content: `File uploaded: ${document.fileName}. Processing...`,
    });

    // Trigger Python service to process document (fire-and-forget)
    processDocument(document);
    uploadedDocuments.push(document);
  }

  // Add document references to conversation
  const documentIds = uploadedDocuments.map((doc) => doc._id);
  await Conversation.findByIdAndUpdate(conversationId, {
    $push: { documents: { $each: documentIds } },
    $addToSet: { sourceIds: { $each: documentIds } },
  });

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        uploadedDocuments,
        `${files.length} file(s) uploaded successfully. Processing started.`,
      ),
    );
});

/**
 * Webhook endpoint for Python service to update document status
 * PATCH /api/v1/documents/:documentId/status
 */
export const updateDocumentStatus = asyncHandler(async (req, res) => {
  const { documentId } = req.params;
  const { status, errorMessage, stage, pageCount } = req.body;
  if (
    status === "processing" &&
    ["extracting", "embedding", "indexing", "ocr", "tables"].includes(stage)
  ) {
    await Document.updateOne(
      { _id: documentId, status: "processing" },
      { $set: { stage } },
    );
    return res.json({ success: true });
  }

  // Validate status
  if (!["processed", "failed"].includes(status)) {
    throw new ApiError(400, "Invalid status. Must be 'processed' or 'failed'");
  }

  // Update document status
  const document = await Document.findByIdAndUpdate(
    documentId,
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
    { new: true },
  );

  if (!document) {
    throw new ApiError(404, "Document not found");
  }

  // Create or update the existing status message for this file
  const messageContent =
    status === "processed"
      ? `File processed successfully: ${document.fileName}`
      : `Failed to process file: ${document.fileName}.`;

  const existingMessage = await Message.findOne({
    conversation: document.conversation,
    role: "system",
    content: {
      $regex: new RegExp(
        document.fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      ),
    },
  }).sort({ createdAt: -1 });

  const systemMessage = existingMessage
    ? await Message.findByIdAndUpdate(
        existingMessage._id,
        { content: messageContent },
        { new: true },
      )
    : await Message.create({
        conversation: document.conversation,
        role: "system",
        content: messageContent,
      });

  // Broadcast update to users viewing this conversation
  const io = req.app.get("io");
  if (io) {
    io.to(document.conversation.toString()).emit("documentStatusUpdated", {
      documentId: document._id.toString(),
      status: document.status,
      errorMessage: document.errorMessage,
      fileName: document.fileName,
      statusMessage: {
        _id: systemMessage._id.toString(),
        role: systemMessage.role,
        content: systemMessage.content,
        createdAt: systemMessage.createdAt,
      },
    });
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, document, "Document status updated successfully"),
    );
});

/**
 * Get all documents in a conversation
 * GET /api/v1/documents/conversation/:conversationId
 */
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
  const { documentId } = req.params;

  // Validate document ID
  if (!mongoose.isValidObjectId(documentId)) {
    throw new ApiError(400, "Invalid document ID");
  }

  // Find document and verify ownership through conversation
  const document = await Document.findById(documentId).populate({
    path: "conversation",
    select: "user documents",
  });

  if (!document) {
    throw new ApiError(404, "Document not found");
  }

  if (document.conversation.user.toString() !== req.user._id.toString()) {
    throw new ApiError(
      403,
      "You can only delete documents from your own conversations",
    );
  }

  // Notify Python service to delete vectors (fire-and-forget)
  axios
    .post(`${process.env.PYTHON_SERVICE_URL}/delete-document`, {
      filePath: document.filePath,
      vectorNamespace: document.vectorNamespace,
    })
    .catch((err) => {
      logger.error("Failed to trigger document cleanup:", err.message);
    });

  // Delete document record
  await Document.findByIdAndDelete(documentId);
  await Conversation.updateMany(
    { user: req.user._id, sourceIds: documentId },
    { $pull: { sourceIds: documentId } },
  );

  // Remove document reference from conversation
  await Conversation.findByIdAndUpdate(document.conversation._id, {
    $pull: { documents: documentId },
  });

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Document deleted successfully"));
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
      { timeout: 30000 },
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
    { _id: doc._id, status: "failed" },
    { $set: { status: "processing", stage: null, errorMessage: null } },
    { new: true },
  );
  if (!next) throw new ApiError(409, "File not ready to retry");
  processDocument(next);
  res.json(new ApiResponse(200, { status: "processing" }, "Retry started"));
});
