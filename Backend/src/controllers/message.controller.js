import { runTurn } from "../services/chat.service.js";
/**
 * Message Controller
 * Handles message edit, delete, and regenerate operations.
 */

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Message } from "../models/Message.model.js";
import { Conversation } from "../models/Conversation.model.js";
import mongoose from "mongoose";
export const updateMessage = asyncHandler(async (req, res) => {
  const { messageId } = req.params;
  const { content } = req.body;

  if (typeof content !== "string" || content.length > 4000 || !content.trim()) {
    throw new ApiError(400, "Message content cannot be empty");
  }
  if (!mongoose.isValidObjectId(messageId)) {
    throw new ApiError(400, "Invalid message ID");
  }

  const message = await Message.findById(messageId).populate("conversation");
  if (!message) throw new ApiError(404, "Message not found");

  if (message.conversation.user.toString() !== req.user._id.toString()) {
    throw new ApiError(403, "You can only edit your own messages");
  }
  if (message.role !== "user") {
    throw new ApiError(403, "You can only edit user messages");
  }

  // Use findByIdAndUpdate to avoid enum validation on untouched fields
  const updated = await Message.findByIdAndUpdate(
    messageId,
    { $set: { content: content.trim() } },
    { returnDocument: "after", runValidators: false },
  );

  return res
    .status(200)
    .json(new ApiResponse(200, updated, "Message updated successfully"));
});
export const editAndRegenerateMessage = asyncHandler(async (req, res) => {
  let message = await Message.findById(req.params.messageId);
  if (
    !message ||
    !(await Conversation.exists({
      _id: message.conversation,
      user: req.user._id,
    }))
  )
    throw new ApiError(404, "Message unavailable");
  if (message.role === "assistant")
    message = await Message.findOne({
      conversation: message.conversation,
      role: "user",
      createdAt: { $lte: message.createdAt },
    }).sort({ createdAt: -1 });
  if (message?.role !== "user")
    throw new ApiError(400, "No question to regenerate");
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const result = await runTurn(
    req.user,
    String(message.conversation),
    {
      content: req.body.content ?? message.content,
      provider: req.body.provider,
      documentIds: message.sourceDocuments.map(String),
    },
    controller.signal,
  );
  res.json(new ApiResponse(200, result));
});
export const deleteMessage = asyncHandler(async (req, res) => {
  const { messageId } = req.params;

  if (!mongoose.isValidObjectId(messageId)) {
    throw new ApiError(400, "Invalid message ID");
  }

  const message = await Message.findById(messageId).populate("conversation");
  if (!message) throw new ApiError(404, "Message not found");

  if (message.conversation.user.toString() !== req.user._id.toString()) {
    throw new ApiError(403, "You can only delete your own messages");
  }
  if (message.role !== "user") {
    throw new ApiError(403, "You can only delete user messages");
  }

  await message.deleteOne();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { deletedIds: [message._id] },
        "Message deleted successfully",
      ),
    );
});
