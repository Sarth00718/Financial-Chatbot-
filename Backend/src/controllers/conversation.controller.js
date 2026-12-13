/**
 * Conversation Controller
 * Handles conversation management and chat messages
 */

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Conversation } from "../models/Conversation.model.js";
import { Message } from "../models/Message.model.js";
import { Document } from "../models/Document.model.js";
import { FEATURE_MODES } from "../config/constants.js";
import mongoose from "mongoose";

import { removeFiles } from "../services/ai.service.js";
const CHAT_MODES = [
  "Smart_Chat",
  "General_Conversation",
  "Document_Analysis",
  "Analytical_Insights",
];
function validateChat({ title, featureUsed }) {
  if (
    title !== undefined &&
    (typeof title !== "string" || !title.trim() || title.length > 200)
  )
    throw new ApiError(400, "Invalid title");
  if (featureUsed && !CHAT_MODES.includes(featureUsed))
    throw new ApiError(400, "Invalid chat mode");
}
export const getAllConversations = asyncHandler(async (req, res) => {
  // Find all conversations for the authenticated user
  const conversations = await Conversation.find({ user: req.user._id })
    .select("title featureUsed pinned archived createdAt updatedAt")
    .sort({ updatedAt: -1 }); // Most recent first

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        conversations,
        "Conversations retrieved successfully",
      ),
    );
});

/**
 * Get a single conversation with all its messages
 * GET /api/v1/conversations/:conversationId
 */
export const getConversationById = asyncHandler(async (req, res) => {
  const { conversationId } = req.params;

  // Validate conversation ID
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }

  // Find conversation and verify ownership
  const conversation = await Conversation.findOne({
    _id: conversationId,
    user: req.user._id,
  }).populate("documents", "fileName fileType status");

  if (!conversation) {
    throw new ApiError(404, "Conversation not found");
  }

  // Filter out deleted documents from active sourceIds while keeping message history intact
  if (conversation.sourceIds?.length) {
    const existingIds = await Document.distinct("_id", {
      _id: { $in: conversation.sourceIds },
    });
    const existingSet = new Set(existingIds.map((id) => id.toString()));
    conversation.sourceIds = conversation.sourceIds.filter((id) =>
      existingSet.has(id.toString()),
    );
  }

  // Get all messages in this conversation
  const messages = await Message.find({ conversation: conversationId })
    .sort({ createdAt: "asc" })
    .select(
      "role content citations feedback sourceDocuments createdAt documentsData insightsData generalData visualizationsData featureUsed analysisType",
    )
    .populate("sourceDocuments", "fileName fileType fileSize status pageCount vectorNamespace");

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { conversation, messages },
        "Conversation details retrieved successfully",
      ),
    );
});

/**
 * Create a new conversation
 * POST /api/v1/conversations
 */
export const createConversation = asyncHandler(async (req, res) => {
  const { title, featureUsed } = req.body;

  // Validate feature mode if provided
  validateChat(req.body);

  // Create new conversation for the authenticated user
  const sourceIds = req.body.sourceIds ?? [];
  if (
    !Array.isArray(sourceIds) ||
    sourceIds.length > 10 ||
    sourceIds.some((id) => !mongoose.isObjectIdOrHexString(id))
  )
    throw new ApiError(400, "Invalid selection");
  if (sourceIds.length) {
    const owned = await Conversation.distinct("_id", { user: req.user._id });
    if (
      (await Document.countDocuments({
        _id: { $in: sourceIds },
        conversation: { $in: owned },
        status: "processed",
      })) !== sourceIds.length
    )
      throw new ApiError(404, "Files unavailable");
  }
  const conversation = await Conversation.create({
    sourceIds,
    user: req.user._id,
    title: title || "New Chat",
    featureUsed: featureUsed || FEATURE_MODES.SMART,
  });

  return res
    .status(201)
    .json(
      new ApiResponse(201, conversation, "Conversation created successfully"),
    );
});

/**
 * Send a chat message and get AI response
 * POST /api/v1/conversations/:conversationId/messages
 */

export const deleteConversation = asyncHandler(async (req, res) => {
  const owner = { _id: req.params.conversationId, user: req.user._id };
  if (!(await Conversation.exists(owner)))
    throw new ApiError(404, "Conversation not found");
  await removeFiles(
    req.user._id,
    await Document.find({ conversation: owner._id }),
  );
  await Conversation.deleteOne(owner);
  await Message.deleteMany({ conversation: owner._id });
  res.json(new ApiResponse(200, {}));
});
export const searchConversations = asyncHandler(async (req, res) => {
  const { q, page = "1", limit = "20" } = req.query;
  if (
    typeof q !== "string" ||
    !q.trim() ||
    q.length > 128 ||
    !/^[1-9]\d{0,5}$/.test(page) ||
    !/^(?:[1-9]\d?|100)$/.test(limit)
  )
    throw new ApiError(400, "Invalid search parameters");
  const user = req.user._id;
  const pattern = new RegExp(
    q.trim().replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"),
    "i",
  );
  const owned = await Conversation.distinct("_id", { user });
  const hits = await Message.distinct("conversation", {
    conversation: { $in: owned },
    role: { $ne: "system" },
    content: pattern,
  });
  const filter = { user, $or: [{ title: pattern }, { _id: { $in: hits } }] };
  const [conversations, total] = await Promise.all([
    Conversation.find(filter)
      .select("title featureUsed pinned archived createdAt updatedAt")
      .sort({ updatedAt: -1 })
      .skip((Number(page) - 1) * limit)
      .limit(Number(limit))
      .lean(),
    Conversation.countDocuments(filter),
  ]);
  res.json(
    new ApiResponse(200, {
      conversations,
      total,
      page: Number(page),
      limit: Number(limit),
    }),
  );
});
export const updateConversation = asyncHandler(async (req, res) => {
  const { conversationId } = req.params;
  const { title, featureUsed, pinned, archived, sourceIds } = req.body;
  if (
    !title &&
    !featureUsed &&
    typeof pinned !== "boolean" &&
    typeof archived !== "boolean" &&
    !Array.isArray(sourceIds)
  ) {
    throw new ApiError(400, "Update fields must be provided");
  }

  if (title && (typeof title !== "string" || title.trim() === "")) {
    throw new ApiError(400, "Title cannot be empty");
  }

  // Validate feature mode
  validateChat(req.body);

  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }

  // Build update object
  const updateData = {};
  if (typeof pinned === "boolean") updateData.pinned = pinned;
  if (typeof archived === "boolean") updateData.archived = archived;
  if (title) updateData.title = title.trim();
  if (featureUsed) updateData.featureUsed = featureUsed;
  if (Array.isArray(sourceIds)) {
    if (sourceIds.some((d) => !mongoose.isValidObjectId(d))) {
      throw new ApiError(400, "Invalid document ID in sourceIds");
    }
    const userConvIds = await Conversation.distinct("_id", { user: req.user._id });
    const ownedDocs = sourceIds.length
      ? await Document.distinct("_id", {
          _id: { $in: sourceIds },
          conversation: { $in: userConvIds },
        })
      : [];
    const ownedSet = new Set(ownedDocs.map((id) => id.toString()));
    if (sourceIds.some((id) => !ownedSet.has(String(id)))) {
      throw new ApiError(403, "One or more selected documents are not accessible");
    }
    updateData.sourceIds = sourceIds;
    updateData.selectionSaved = true;
  }

  // Update conversation (verify ownership)
  const conversation = await Conversation.findOneAndUpdate(
    { _id: conversationId, user: req.user._id },
    updateData,
    { returnDocument: "after", runValidators: true },
  );

  if (!conversation) {
    throw new ApiError(404, "Conversation not found");
  }

  // Filter out deleted documents from active sourceIds while keeping message history intact
  if (conversation.sourceIds?.length) {
    const existingIds = await Document.distinct("_id", {
      _id: { $in: conversation.sourceIds },
    });
    const existingSet = new Set(existingIds.map((id) => id.toString()));
    conversation.sourceIds = conversation.sourceIds.filter((id) =>
      existingSet.has(id.toString()),
    );
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, conversation, "Conversation updated successfully"),
    );
});
