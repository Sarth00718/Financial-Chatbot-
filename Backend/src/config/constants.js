/**
 * Application Constants
 * Central place for all constant values used across the application
 */

import { fileURLToPath } from "node:url";

// Database name

// File uploads
export const UPLOADS_DIR =
  process.env.UPLOADS_DIR ||
  fileURLToPath(new URL("../../uploads", import.meta.url));
export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB in bytes
export const MAX_FILES_PER_UPLOAD = 10;

// Allowed file types for document upload
export const ALLOWED_FILE_TYPES = {
  ".pdf": ["application/pdf"],
  ".xlsx": [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
  ".xls": ["application/vnd.ms-excel"],
  ".csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  ".txt": ["text/plain"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
};

// User roles & centralized RBAC permissions
export const ROLES = {
  USER: "user",
  ANALYST: "analyst",
  ADMIN: "admin",
};

export const PERMISSIONS = {
  CHAT: "chat",
  DOCUMENTS: "documents",
  SETTINGS: "settings",
  ANALYTICS: "analytics",
  COMPARE: "compare",
  REPORTS: "reports",
  EXECUTIVE: "executive",
  ADMIN_USERS: "admin:users",
  ADMIN_SYSTEM: "admin:system",
};

export const ROLE_PERMISSIONS = {
  [ROLES.USER]: [PERMISSIONS.CHAT, PERMISSIONS.DOCUMENTS, PERMISSIONS.SETTINGS],
  [ROLES.ANALYST]: [
    PERMISSIONS.CHAT,
    PERMISSIONS.DOCUMENTS,
    PERMISSIONS.SETTINGS,
    PERMISSIONS.ANALYTICS,
    PERMISSIONS.COMPARE,
    PERMISSIONS.REPORTS,
    PERMISSIONS.EXECUTIVE,
  ],
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
};

// Message roles
export const MESSAGE_ROLES = {
  USER: "user",
  ASSISTANT: "assistant",
  SYSTEM: "system",
};

// Document processing status
export const DOCUMENT_STATUS = {
  UPLOADING: "uploading",
  PROCESSING: "processing",
  PROCESSED: "processed",
  FAILED: "failed",
};

// Feature modes for conversations
export const FEATURE_MODES = {
  SMART: "Smart_Chat",
  DOCUMENT: "Document_Analysis",
  ANALYTICAL: "Analytical_Insights",
  GENERAL: "General_Conversation",
  EXECUTIVE_SUMMARY: "executive_summary",
  FINANCIAL_RATIOS: "financial_ratios",
  SWOT_ANALYSIS: "swot_analysis",
  RISK_ANALYSIS: "risk_analysis",
  COMPANY_COMPARISON: "company_comparison",
  MULTI_DOCUMENT_COMPARISON: "multi_document_comparison",
  KPI_EXTRACTION: "kpi_extraction",
  EXPLAIN_MODE: "explain_mode",
  TREND_ANALYSIS: "trend_analysis",
  REPORT_GENERATOR: "report_generator",
};
