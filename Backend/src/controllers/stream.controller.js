import axios from "axios";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import mongoose from "mongoose";
import { Conversation } from "../models/Conversation.model.js";
import { Document } from "../models/Document.model.js";
import { Message } from "../models/Message.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
export const models = asyncHandler(async (req, res) => {
  const { data } = await axios.get(process.env.PYTHON_SERVICE_URL + "/models", {
    timeout: 5000,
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
const running = new Set();
export const stream = asyncHandler(async (req, res) => {
  const { conversationId } = req.params;
  const { content, documentIds = [], provider = "auto", requestId } = req.body;
  if (
    !mongoose.isObjectIdOrHexString(conversationId) ||
    typeof content !== "string" ||
    !content.trim() ||
    typeof requestId !== "string" ||
    !/^[\w-]{16,80}$/.test(requestId) ||
    !Array.isArray(documentIds) ||
    documentIds.some((d) => !mongoose.isObjectIdOrHexString(d)) ||
    !["auto", "groq", "gemini"].includes(provider)
  )
    throw new ApiError(400, "Invalid request");
  const conversation = await Conversation.findOne({
    _id: conversationId,
    user: req.user._id,
  });
  if (!conversation) throw new ApiError(404, "Chat not found");
  const ids = await Conversation.distinct("_id", { user: req.user._id });
  const sources = await Document.find({
    _id: { $in: documentIds },
    conversation: { $in: ids },
    status: "processed",
  });
  if (sources.length !== documentIds.length)
    throw new ApiError(409, "Documents unavailable");
  if (running.has(conversationId))
    throw new ApiError(409, "Another request is active");
  running.add(conversationId);
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  res.set({
    "Content-Type": "application/x-ndjson",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const send = (event) => {
    if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
  };
  try {
    // Stable IDs let a retry recover a saved answer without duplicating a turn.
    const messageId = (role) =>
      createHash("sha256")
        .update([req.user._id, conversationId, requestId, role].join("/"))
        .digest("hex")
        .slice(0, 24);
    const featureUsed = conversation.featureUsed || "Smart_Chat";
    const attributes = {
      conversation: conversationId,
      featureUsed,
      sourceDocuments: documentIds,
    };
    const userMessage = await Message.findOneAndUpdate(
      { _id: messageId("user"), conversation: conversationId },
      {
        $setOnInsert: {
          ...attributes,
          createdAt: new Date(),
          updatedAt: new Date(),
          content,
          role: "user",
        },
      },
      { upsert: true, new: true, timestamps: false, setDefaultsOnInsert: true },
    );
    const previous = await Message.findOne({
      _id: messageId("assistant"),
      conversation: conversationId,
    });
    if (previous) {
      send({ result: { userMessage, assistantMessage: previous } });
      return;
    }
    send({ userMessage });
    const history = await Message.find({
      conversation: conversationId,
      role: { $in: ["user", "assistant"] },
      _id: { $ne: userMessage._id },
    })
      .sort({ createdAt: -1 })
      .select("role content -_id")
      .limit(20)
      .lean();
    const response = await axios.post(
      process.env.PYTHON_SERVICE_URL + "/query-stream",
      {
        question: content,
        featureUsed,
        provider,
        chatHistory: history.reverse(),
        vectorNamespaces: sources.map((d) => d.vectorNamespace),
      },
      { signal: controller.signal, responseType: "stream", timeout: 165000 },
    );
    let answer;
    for await (const line of createInterface({
      input: response.data,
      crlfDelay: Infinity,
    })) {
      const event = JSON.parse(line);
      if (event.error) throw Error("Generation failed");
      if (event.final) answer = event.final;
      else send(event);
    }
    if (!answer?.answer?.trim() || controller.signal.aborted)
      throw Error("Incomplete response");
    const assistantMessage = await Message.create({
      ...attributes,
      _id: messageId("assistant"),
      role: "assistant",
      content: answer.answer,
      citations: answer.citations,
      documentsData: answer.documents,
      insightsData: answer.insights,
      generalData: answer.general,
      visualizationsData: answer.visualizations,
      analysisType: answer.analysisType,
    });
    await Promise.all([
      Conversation.updateOne(
        { _id: conversationId },
        { updatedAt: new Date(), sourceIds: documentIds, selectionSaved: true },
      ),
      Document.updateMany(
        { _id: { $in: documentIds } },
        { lastAnalyzed: new Date() },
      ),
    ]);
    send({ result: { userMessage, assistantMessage } });
  } catch {
    send({ error: true });
  } finally {
    running.delete(conversationId);
    if (!res.destroyed) res.end();
  }
});
