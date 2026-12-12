# Workspace changes

This inventory compares source files against a SHA-256 snapshot taken before edits. Dependencies, runtime data, uploads, indexes, caches and build output are excluded. The original workspace had no Git history available.

## Implementation summary

- Replaced separate chat and dashboard layouts with one protected shell. Added grouped conversations, search, mobile navigation, persistent pinning and archive state, a shared appearance system and account settings.
- Replaced the chat transport used by the React UI with an optional authenticated streaming route. Original HTTP and Socket.IO endpoints remain. Added request-scoped provider selection, cancellation, replay, source selection, ratings, exports and append-only resubmission.
- Added a library and owner-checked file access, processing stages, PDF and text review, and citation context. Linked files remain owned by their original conversation. Added text parsers for DOCX and PPTX, sheet-level Excel metadata and PDF page counts.
- Added financial analysis, comparison and report routes. Retained usage at /dashboard and mapped /executive to financial analytics. Reworked authentication and admin screens and connected SMTP password recovery.
- Added optional document, conversation, user and message fields. No data migrations, backfills, credential edits or deployment changes were performed.

## Removed direct frontend dependencies

- `@mui/icons-material`
- `@mui/lab`
- `@mui/x-data-grid`
- `chart.js`
- `framer-motion`
- `html2canvas`
- `jspdf-autotable`
- `react-chartjs-2`
- `react-hook-form`
- `socket.io-client`

Lucide supplies UI icons. Recharts renders charts. Socket.IO remains available on the server. PDF and Word exports load on demand. Some packages, including html2canvas, can still be present transitively. Python requirements add xlrd for legacy XLS parsing. ESLint and Prettier are invoked through npx. No new frontend runtime dependency was added.

The retired source files were checked against the static and dynamic entry graph, router, public assets and build configuration. Their active responsibilities were consolidated into the new features. The existing EditorConfig and deployment definitions were retained.

## Modified files (52)

- `Backend/package.json`
- `Backend/src/config/database.js`
- `Backend/src/controllers/admin.controller.js`
- `Backend/src/controllers/auth.controller.js`
- `Backend/src/controllers/conversation.controller.js`
- `Backend/src/controllers/document.controller.js`
- `Backend/src/controllers/enterprise.controller.js`
- `Backend/src/middlewares/errorHandler.middleware.js`
- `Backend/src/middlewares/requestLogger.middleware.js`
- `Backend/src/models/Conversation.model.js`
- `Backend/src/models/Document.model.js`
- `Backend/src/models/Message.model.js`
- `Backend/src/models/User.model.js`
- `Backend/src/routes/auth.routes.js`
- `Backend/src/routes/conversation.routes.js`
- `Backend/src/routes/document.routes.js`
- `Backend/src/routes/message.routes.js`
- `Backend/src/server.js`
- `Backend/src/services/email.service.js`
- `Frontend/index.html`
- `Frontend/package-lock.json`
- `Frontend/package.json`
- `Frontend/public/apple-touch-icon.svg`
- `Frontend/public/icon-192.svg`
- `Frontend/public/icon-512.svg`
- `Frontend/public/logo.svg`
- `Frontend/public/og-image.svg`
- `Frontend/public/twitter-image.svg`
- `Frontend/src/components/ExportReports.jsx`
- `Frontend/src/contexts/AuthContext.jsx`
- `Frontend/src/contexts/ThemeContext.jsx`
- `Frontend/src/index.css`
- `Frontend/src/main.jsx`
- `Frontend/src/theme/muiTheme.js`
- `Frontend/src/utils/api.js`
- `Frontend/vite.config.js`
- `Python-Backend/app/api/endpoints/chat.py`
- `Python-Backend/app/core/prompts.py`
- `Python-Backend/app/core/settings.py`
- `Python-Backend/app/schemas/domain_schemas.py`
- `Python-Backend/app/services/document_processor.py`
- `Python-Backend/app/services/parsers/base_parser.py`
- `Python-Backend/app/services/parsers/basic_parsers.py`
- `Python-Backend/app/services/parsers/pdf_parser.py`
- `Python-Backend/app/services/rag/chat_workflow.py`
- `Python-Backend/app/services/rag/core.py`
- `Python-Backend/app/services/vector_store.py`
- `Python-Backend/requirements.txt`
- `README.md`
- `docs/API.md`
- `docs/README.md`
- `docs/SETUP.md`

## New files (37)

- `Backend/src/controllers/recovery.controller.js`
- `Backend/src/controllers/stream.controller.js`
- `Backend/tests/workspace.test.js`
- `Frontend/.prettierrc`
- `Frontend/eslint.config.js`
- `Frontend/src/components/layout/AppShell.jsx`
- `Frontend/src/components/layout/Sidebar.jsx`
- `Frontend/src/components/layout/shell.css`
- `Frontend/src/components/ui/Controls.jsx`
- `Frontend/src/features/admin/Admin.jsx`
- `Frontend/src/features/analytics/Finance.jsx`
- `Frontend/src/features/analytics/Results.jsx`
- `Frontend/src/features/analytics/finance.css`
- `Frontend/src/features/auth/Auth.jsx`
- `Frontend/src/features/auth/auth.css`
- `Frontend/src/features/chat/Chat.jsx`
- `Frontend/src/features/chat/Composer.jsx`
- `Frontend/src/features/chat/Message.jsx`
- `Frontend/src/features/chat/chat.css`
- `Frontend/src/features/documents/FileControls.jsx`
- `Frontend/src/features/documents/Library.jsx`
- `Frontend/src/features/documents/Preview.jsx`
- `Frontend/src/features/documents/Upload.jsx`
- `Frontend/src/features/documents/documents.css`
- `Frontend/src/features/settings/Settings.jsx`
- `Frontend/vite-run.js`
- `Python-Backend/app/services/rag/stream.py`
- `Python-Backend/tests/test_stream.py`
- `docs/CHANGES.md`
- `docs/VERIFICATION.md`
- `docs/screenshots/chat-1440.png`
- `docs/screenshots/chat-390.png`
- `docs/screenshots/dark-1440.png`
- `docs/screenshots/dark-390.png`
- `docs/screenshots/drawer-390.png`
- `docs/screenshots/login-1440.png`
- `docs/screenshots/login-390.png`

## Removed files (24)

- `Frontend/src/components/AnalysisResultView.jsx`
- `Frontend/src/components/ChatInput.jsx`
- `Frontend/src/components/CitationPanel.jsx`
- `Frontend/src/components/DataVisualization.jsx`
- `Frontend/src/components/EnterpriseInsights.jsx`
- `Frontend/src/components/ErrorBoundary.jsx`
- `Frontend/src/components/FeatureSelector.jsx`
- `Frontend/src/components/Message.jsx`
- `Frontend/src/components/ProtectedRoute.jsx`
- `Frontend/src/components/Sidebar.jsx`
- `Frontend/src/components/SmartSuggestions.jsx`
- `Frontend/src/components/ThemeToggle.jsx`
- `Frontend/src/components/VoiceInput.jsx`
- `Frontend/src/components/layout/AppLayout.jsx`
- `Frontend/src/components/ui/LoadingSkeleton.jsx`
- `Frontend/src/features/chat/ChatWelcome.jsx`
- `Frontend/src/pages/AdminDashboard.jsx`
- `Frontend/src/pages/ChatPage.jsx`
- `Frontend/src/pages/ExecutiveDashboard.jsx`
- `Frontend/src/pages/LoginPage.jsx`
- `Frontend/src/pages/RegisterPage.jsx`
- `Frontend/src/pages/UserDashboard.jsx`
- `Frontend/src/theme/MuiThemeWrapper.jsx`
- `Frontend/src/utils/normalizeAnalysisResult.js`

