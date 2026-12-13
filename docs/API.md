# API contracts

Express mounts the following routes beneath /api/v1. The client uses HTTP-only session cookies and a shared refresh request. Ordinary successful JSON responses wrap the payload in data. Exports, downloads and streaming have separate response types.

| Area | Contract |
| --- | --- |
| Session | POST /auth/register, /auth/login, /auth/refresh and /auth/logout. GET /auth/me. PATCH /auth/profile. POST /auth/change-password. |
| OAuth and recovery | GET /auth/options returns google and recovery flags. GET /auth/google and /auth/google/callback retain the existing redirect flow. POST /auth/forgot-password accepts email. POST /auth/reset-password accepts token, newPassword and confirmPassword. |
| History | GET and POST /conversations. GET /conversations/search?q=... searches titles and message content. GET, PATCH and DELETE /conversations/:id. Optional sourceIds on creation link ready files owned by the user. PATCH supports title, featureUsed, pinned and archived. |
| Chat | POST /conversations/:id/messages retains the original JSON contract. POST /conversations/:id/stream adds streamed delivery. GET /conversations/models lists configured chat model identifiers and labels. |
| Messages | PATCH and DELETE /messages/:id, POST /messages/:id/regenerate remain available. Regeneration appends a turn without deleting subsequent messages. PATCH /messages/:id/feedback accepts up, down or null in feedback. |
| Documents | POST /documents/upload uses multipart fields conversationId and repeated documents. Accepts PDF, Excel (XLSX, XLS), CSV, TXT, PNG and JPEG (JPG, JPEG). Up to 10 files per batch and 50 MB per file. GET /documents/conversation/:id and DELETE /documents/:id keep the existing contract. |
| Library | GET /documents lists files owned through the user's conversations. GET /documents/:id/file downloads the original. PATCH /documents/:id accepts fileName with an unchanged extension. POST /documents/:id/retry retries failed files. With reindex set to true, it rebuilds an owned processed file from the original. |
| Status | PATCH /documents/:id/status is the internal callback. The server accepts processing with a stage, processed with optional pageCount, or failed. The client polls while processing is pending. |
| Enterprise | Analyst or administrator only. GET /enterprise/analysis-types and /enterprise/search. POST /enterprise/analyze, /enterprise/charts and /enterprise/audit-summary accept documentIds or conversationId. Analysis takes analysisType and optional question. saveReport requests a saved sourced report or executive summary. |
| Usage | GET /analytics/user, /analytics/admin and /analytics/export. The export returns JSON or CSV directly. |
| Administration | Admin role required for GET /admin/statistics, /admin/health, /admin/logs, /admin/users and /admin/users/:id, PATCH /admin/users/:id/role and /admin/users/:id/status, and DELETE /admin/users/:id. |
| Health | GET /health. |

## Streaming chat

The POST body includes content, a unique requestId, documentIds and provider (auto, gemini or groq). Express verifies ownership and processing state before resolving namespaces. It saves a user message, sends up to 20 recent non-system history items with the same selection to FastAPI and forwards newline-delimited JSON. Records can carry userMessage, status, reset, delta, error or result. A successful result contains the persisted userMessage and assistantMessage. General conversation can stream answer text. Document responses return status and a validated final result. Structured findings and citations arrive at completion.

Retry a failed request with the original requestId and unchanged body. Saved answers can be recovered by request ID. A process-local guard rejects concurrent generations in one chat. Cancellation aborts the browser request and upstream transport. Providers may complete work already submitted. Interrupted partial text is discarded. The user message remains available to retry. A changed payload cannot reuse a saved request ID.

## Internal services

FastAPI retains /query, /process-document, /delete-document, /delete-documents, /audit-summary and the enterprise routes. /models and /query-stream support the new UI. Model calls and embeddings stay server-side. FastAPI is an internal dependency and must not be exposed directly to browser clients. The original Socket.IO handlers remain available for existing clients.

All FastAPI routes except GET /health require the x-webhook-secret header. Express resolves document IDs through the authenticated owner and processed state before sending namespaces. Keep the service on a private network. A service credential authorizes internal requests and is never a browser credential.

POST /financial/calculate accepts a metric, a mapping of numeric inputs and optional currency and period. GET /financial/formulas lists the supported names. The client must supply inputs in one compatible unit. The assistant uses a conservative parser for labelled rows. It will skip ambiguous calculations. Sources contain sourceId, documentId, namespace, filename, chunkId, page or sheet when present, and snippet. Historic citations can still display a saved excerpt after a file is deleted.

Use at most ten selected files, a question of up to 4,000 characters and a unique 16–80 character requestId. Save selection on a successful turn. Regeneration from the UI is a new request. The provider field is also accepted by analysis and audit. Audit returns the original numeric data mapping plus insights, citations and answer. Service errors use a safe message. Stream errors arrive as an error event after headers, including REINDEX_REQUIRED when an index cannot be loaded.
