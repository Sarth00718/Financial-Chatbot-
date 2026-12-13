import axios from "axios";
import { runTurn } from "../services/chat.service.js";
import { aiOptions } from "../services/ai.service.js";
import { Conversation } from "../models/Conversation.model.js";

import { Message } from "../models/Message.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
export const models = asyncHandler(async (req, res) => {
  const { data } = await axios.get(process.env.PYTHON_SERVICE_URL + "/models", {
    ...aiOptions({ timeout: 5000 }),
  });
  res.json(new ApiResponse(200, data, "Models"));
});
export const feedback = asyncHandler(async (req, res) => {
  const { feedback } = req.body;
  if (!["up", "down", null].includes(feedback))
    throw new ApiError(400, "Invalid rating");
  const msg = await Message.findOne({
    _id: req.params.messageId,
    role: "assistant",
  });
  if (
    !msg ||
    !(await Conversation.exists({ _id: msg.conversation, user: req.user._id }))
  )
    throw new ApiError(404, "Message unavailable");
  await Message.updateOne({ _id: msg._id }, { $set: { feedback } });
  res.json(new ApiResponse(200, { feedback }, "Feedback saved"));
});

export const stream = asyncHandler(async (req, res) => {
  if (!req.body.requestId) throw new ApiError(400, "Request ID required");
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const send = (event) => {
    if (res.destroyed) return;
    if (!res.headersSent)
      res.set({
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      });
    res.write(JSON.stringify(event) + "\n");
  };
  try {
    const result = await runTurn(
      req.user,
      req.params.conversationId,
      req.body,
      controller.signal,
      send,
    );
    send({ result });
  } catch (error) {
    if (!res.headersSent) throw error;
    send({
      error: true,
      code: error.statusCode === 409 ? "REINDEX_REQUIRED" : "GENERATION_FAILED",
    });
  }
  if (!res.destroyed) res.end();
});
export const sendChatMessage = asyncHandler(async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const result = await runTurn(
    req.user,
    req.params.conversationId,
    req.body,
    controller.signal,
  );
  res.status(201).json(new ApiResponse(201, result));
});
