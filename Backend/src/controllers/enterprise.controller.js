/**
 * Enterprise Controller
 * Proxies enterprise AI analysis to Python service
 */

import { Message } from "../models/Message.model.js";
import axios from "axios";
import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import logger from "../services/logger.service.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Conversation } from "../models/Conversation.model.js";
import { Document } from "../models/Document.model.js";

const getPythonUrl = () => {
  const url = process.env.PYTHON_SERVICE_URL;
  if (!url) {
    throw new ApiError(500, "Missing PYTHON_SERVICE_URL configuration");
  }
  return url;
};

const VALID_ANALYSIS_TYPES = [
  "executive_summary",
  "financial_ratios",
  "swot_analysis",
  "risk_analysis",
  "company_comparison",
  "multi_document_comparison",
  "kpi_extraction",
  "explain_mode",
  "trend_analysis",
  "report_generator",
];

/**
 * Resolve vector namespaces from conversation or explicit document IDs
 */
import {
  aiOptions,
  sourcesFor,
  verifySources,
} from "../services/ai.service.js";
async function resolveNamespaces(userId, { conversationId, documentIds }) {
  if (!documentIds?.length && mongoose.isObjectIdOrHexString(conversationId)) {
    const c = await Conversation.findOne({ _id: conversationId, user: userId });
    if (!c) throw new ApiError(404, "Conversation unavailable");
    documentIds = c.selectionSaved ? c.sourceIds : c.documents;
  }
  const docs = await sourcesFor(userId, documentIds);
  if (!docs.length) throw new ApiError(400, "Choose ready documents");
  return docs.map((d) => d.vectorNamespace);
}
export const runEnterpriseAnalysis = asyncHandler(async (req, res) => {
  const { analysisType, conversationId, documentIds, question = "" } = req.body;
  if (typeof question !== "string" || question.length > 4000)
    throw new ApiError(400, "Invalid question");
  if (
    ["company_comparison", "multi_document_comparison"].includes(
      analysisType,
    ) &&
    documentIds?.length < 2
  )
    throw new ApiError(400, "Choose two documents");

  if (!analysisType || !VALID_ANALYSIS_TYPES.includes(analysisType)) {
    throw new ApiError(
      400,
      `Invalid analysisType. Must be one of: ${VALID_ANALYSIS_TYPES.join(", ")}`,
    );
  }

  const vectorNamespaces = await resolveNamespaces(req.user._id, {
    conversationId,
    documentIds,
  });

  try {
    const response = await axios.post(
      `${getPythonUrl()}/enterprise/analyze`,
      {
        analysisType,
        vectorNamespaces,
        question: question || "",
        chatHistory: [],
        provider: req.body.provider ?? "auto",
      },
      aiOptions(),
    );

    const result = response.data;
    const sources = await Document.find({
      vectorNamespace: { $in: vectorNamespaces },
      status: "processed",
    }).select("fileName vectorNamespace");
    if (sources.length !== vectorNamespaces.length)
      throw new ApiError(409, "Documents changed");
    verifySources(result, sources);
    const sourceIds = sources.map((d) => d._id);
    await Document.updateMany(
      { _id: { $in: sourceIds } },
      { lastAnalyzed: new Date() },
    );
    if (
      req.body.saveReport === true &&
      ["report_generator", "executive_summary"].includes(analysisType) &&
      result.answer?.trim() &&
      result.citations?.length
    ) {
      const chat = await Conversation.create({
        user: req.user._id,
        title:
          (analysisType === "report_generator" ? "Report" : "Summary") +
          " · " +
          sources[0].fileName,
        featureUsed: analysisType,
        sourceIds,
      });
      const common = {
        conversation: chat._id,
        sourceDocuments: sourceIds,
        featureUsed: analysisType,
      };
      await Message.create({
        ...common,
        role: "user",
        content:
          question?.trim() || "Generate " + analysisType.replaceAll("_", " "),
      });
      await Message.create({
        ...common,
        role: "assistant",
        content: result.answer,
        citations: result.citations,
        insightsData: result.insights,
        documentsData: result.documents,
        generalData: result.general,
        visualizationsData: result.visualizations,
        analysisType,
      });
      result.reportId = chat._id;
    }
    return res
      .status(200)
      .json(
        new ApiResponse(200, response.data, "Enterprise analysis completed"),
      );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.error("Enterprise analysis unavailable");
    throw new ApiError(502, "Enterprise AI service unavailable");
  }
});

/**
 * GET /api/v1/enterprise/analysis-types
 */
export const getAnalysisTypes = asyncHandler(async (req, res) => {
  const response = await axios.get(
    getPythonUrl() + "/enterprise/analysis-types",
    aiOptions({ timeout: 10000 }),
  );
  res.json(new ApiResponse(200, response.data));
});
export const getEnterpriseCharts = asyncHandler(async (req, res) => {
  const { analysisType, conversationId, documentIds, question = "" } = req.body;
  if (typeof question !== "string" || question.length > 4000)
    throw new ApiError(400, "Invalid question");
  if (
    ["company_comparison", "multi_document_comparison"].includes(
      analysisType,
    ) &&
    documentIds?.length < 2
  )
    throw new ApiError(400, "Choose two documents");

  if (!analysisType || !VALID_ANALYSIS_TYPES.includes(analysisType)) {
    throw new ApiError(
      400,
      `Invalid analysisType. Must be one of: ${VALID_ANALYSIS_TYPES.join(", ")}`,
    );
  }

  const vectorNamespaces = await resolveNamespaces(req.user._id, {
    conversationId,
    documentIds,
  });

  try {
    const response = await axios.post(
      `${getPythonUrl()}/enterprise/charts`,
      {
        analysisType,
        vectorNamespaces,
        question: question || "",
        chatHistory: [],
        provider: req.body.provider ?? "auto",
      },
      aiOptions(),
    );

    return res
      .status(200)
      .json(new ApiResponse(200, response.data, "Enterprise charts retrieved"));
  } catch (error) {
    logger.error("Chart extraction unavailable");
    throw new ApiError(502, "Enterprise AI service unavailable");
  }
});

/**
 * POST /api/v1/enterprise/audit-summary
 */
export const getAuditSummary = asyncHandler(async (req, res) => {
  const { conversationId, documentIds } = req.body;
  const vectorNamespaces = await resolveNamespaces(req.user._id, {
    conversationId,
    documentIds,
  });

  try {
    const response = await axios.post(
      `${getPythonUrl()}/audit-summary`,
      { vectorNamespaces, provider: req.body.provider ?? "auto" },
      aiOptions(),
    );
    return res
      .status(200)
      .json(new ApiResponse(200, response.data, "Audit summary retrieved"));
  } catch (error) {
    logger.error("Audit summary unavailable");
    throw new ApiError(502, "Audit summary service unavailable");
  }
});

/**
 * GET /api/v1/enterprise/search
 * Advanced search across conversations
 */
export const advancedSearch = asyncHandler(async (req, res) => {
  const { q } = req.query;

  if (typeof q !== "string" || q.length > 128 || !q.trim()) {
    throw new ApiError(400, "Search query is required");
  }

  const results = { conversations: [] };

  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  results.conversations = await Conversation.find({
    user: req.user._id,
    title: { $regex: escapedQ, $options: "i" },
  })
    .select("title featureUsed updatedAt")
    .sort({ updatedAt: -1 })
    .limit(20);

  return res
    .status(200)
    .json(new ApiResponse(200, results, "Search completed"));
});
