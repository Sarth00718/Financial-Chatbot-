/**
 * Message Model
 * Represents individual messages in a conversation
 */

import mongoose from "mongoose";
import { MESSAGE_ROLES, FEATURE_MODES } from "../config/constants.js";

const messageSchema = new mongoose.Schema(
  {
    // Reference to the conversation this message belongs to
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    // Role of the message sender (user, assistant, or system)
    role: {
      type: String,
      required: true,
      enum: Object.values(MESSAGE_ROLES),
    },
    // Content of the message
    content: {
      type: String,
      required: true,
    },
    // Optional: Documents referenced in this message
    requestHash: { type: String, select: false },
    feedback: { type: String, enum: ["up", "down", null] },
    sourceDocuments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Document",
      },
    ],
    // Source citations from RAG retrieval
    citations: [
      {
        page: { type: String, default: "N/A" },
        sourceId: String,
        documentId: String,
        chunkId: String,
        filename: String,
        sheet: String,
        source: { type: String, default: "" },
        type: { type: String, default: "text" },
        snippet: { type: String, default: "" },
        namespace: { type: String, default: "" },
      },
    ],
    // Feature mode used when the message was created
    featureUsed: {
      type: String,
      enum: [...Object.values(FEATURE_MODES), null],
      default: null,
      index: true,
    },
    // Structured data from AI
    documentsData: { type: mongoose.Schema.Types.Mixed, default: {} },
    insightsData: { type: mongoose.Schema.Types.Mixed, default: {} },
    generalData: { type: mongoose.Schema.Types.Mixed, default: {} },
    visualizationsData: { type: mongoose.Schema.Types.Mixed, default: [] },
    // Analysis type for enterprise modes
    analysisType: { type: String, default: null },
  },
  { timestamps: true }, // Automatically add createdAt and updatedAt
);

messageSchema.index({ conversation: 1, createdAt: -1 });
export const Message = mongoose.model("Message", messageSchema);
