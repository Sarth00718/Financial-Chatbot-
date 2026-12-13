import { randomUUID } from "node:crypto";
import { aiOptions, sourcesFor, verifySources } from "./ai.service.js";
import axios from "axios";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import mongoose from "mongoose";
import { Conversation } from "../models/Conversation.model.js";
import { Document } from "../models/Document.model.js";
import { Message } from "../models/Message.model.js";
import { ApiError } from "../utils/ApiError.js";
const running = new Set();
export async function runTurn(
  user,
  conversationId,
  body,
  signal,
  send = () => {},
) {
  const { content, provider = "auto", requestId = randomUUID() } = body;
  let { documentIds } = body;
  if (
    !mongoose.isObjectIdOrHexString(conversationId) ||
    (documentIds !== undefined &&
      (!Array.isArray(documentIds) ||
        documentIds.some((id) => !mongoose.isObjectIdOrHexString(id)))) ||
    typeof content !== "string" ||
    !content.trim() ||
    content.length > 4000 ||
    typeof requestId !== "string" ||
    !/^[\w-]{16,80}$/.test(requestId) ||
    !["auto", "groq", "gemini"].includes(provider)
  )
    throw new ApiError(400, "Invalid request");
  const conversation = await Conversation.findOne({
    _id: conversationId,
    user: user._id,
  });
  if (!conversation) throw new ApiError(404, "Chat not found");
  const featureUsed = conversation.featureUsed || "Smart_Chat";
  if (
    ![
      "Smart_Chat",
      "General_Conversation",
      "Document_Analysis",
      "Analytical_Insights",
    ].includes(featureUsed) &&
    !["admin", "analyst"].includes(user.role)
  )
    throw new ApiError(403, "Analyst access required");
  documentIds ??=
    (conversation.selectionSaved || conversation.sourceIds?.length
      ? conversation.sourceIds
      : conversation.documents
    )?.map(String) ?? [];
  if (featureUsed === "General_Conversation") documentIds = [];
  const sources = await sourcesFor(user._id, documentIds);
  const requestHash = createHash("sha256")
    .update(JSON.stringify([content, featureUsed, provider, documentIds]))
    .digest("hex");
  if (running.has(conversationId))
    throw new ApiError(409, "Another request is active");
  running.add(conversationId);
  try {
    const messageId = (role) =>
      createHash("sha256")
        .update([user._id, conversationId, requestId, role].join("/"))
        .digest("hex")
        .slice(0, 24);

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
          requestHash,
          role: "user",
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        timestamps: false,
        setDefaultsOnInsert: true,
        projection: {
          requestHash: 1,
          content: 1,
          sourceDocuments: 1,
          role: 1,
          featureUsed: 1,
          conversation: 1,
          createdAt: 1,
        },
      },
    );
    if (
      userMessage.content !== content ||
      (userMessage.requestHash && userMessage.requestHash !== requestHash)
    )
      throw new ApiError(409, "Request ID already used");
    userMessage.requestHash = undefined;
    const previous = await Message.findOne({
      _id: messageId("assistant"),
      conversation: conversationId,
    });
    if (previous) {
      return { userMessage, assistantMessage: previous };
    }
    send({ userMessage });
    const history = await Message.find({
      conversation: conversationId,
      role: { $in: ["user", "assistant"] },
      _id: { $ne: userMessage._id },
      sourceDocuments: documentIds.length
        ? { $all: documentIds, $size: documentIds.length }
        : { $size: 0 },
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
      aiOptions({ signal, responseType: "stream", timeout: 165000 }),
    );
    let answer;
    for await (const line of createInterface({
      input: response.data,
      crlfDelay: Infinity,
    })) {
      const event = JSON.parse(line);
      if (event.error)
        throw new ApiError(
          event.code === "REINDEX_REQUIRED" ? 409 : 502,
          "Generation failed",
        );
      if (event.final) answer = event.final;
      else send(event);
    }
    if (!answer?.answer?.trim() || signal.aborted)
      throw Error("Incomplete response");
    verifySources(answer, sources);
    if (sources.length) await sourcesFor(user._id, documentIds);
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
    const [updated] = await Promise.all([
      Conversation.updateOne(
        { _id: conversationId },
        { updatedAt: new Date(), sourceIds: documentIds, selectionSaved: true },
      ),
      Document.updateMany(
        { _id: { $in: documentIds } },
        { lastAnalyzed: new Date() },
      ),
    ]);
    if (updated?.matchedCount === 0) {
      await Message.deleteMany({
        _id: { $in: [userMessage._id, assistantMessage._id] },
        conversation: conversationId,
      });
      throw new ApiError(409, "Conversation removed");
    }
    return { userMessage, assistantMessage };
  } finally {
    running.delete(conversationId);
  }
}
