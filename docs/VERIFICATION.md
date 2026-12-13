# FinChat AI verification

Local audit on 13 December 2026. Windows, Node 22.13.1, Python 3.12.14, disposable MongoDB 8.0.12, installed Chrome, separate uploads and vector storage. Existing databases, uploads and indexes were not used as test fixtures.

## Release decision

The main demonstration workflow passed with synthetic data. Production deployment remains blocked. Credential-bearing files are tracked in the original repository. The initial ECS inspection printed some multi-line credential values despite filtering. Treat affected database, OAuth, model, signing and service-account credentials as exposed. Rotate or revoke through the respective owners and review Git history and deployment logs before publishing. No rotation, history rewrite, cloud change or credential relocation was performed.

SHA-256 comparisons matched all six private files, comprising five environment files and the Vision credential. Git also showed no changes to the ECS template or Vision key. The ZIP omits both tracked sensitive files and the associated automatic deployment workflow. The checkout still contains them. A shared WEBHOOK_SECRET must be supplied to both services. The original local configuration lacked this. Test processes used independent temporary secrets.

## Audit and corrections

| Finding and cause | Change |
| --- | --- |
| Separate Socket.IO, REST, regeneration and streaming code disagreed on history, roles and storage | Shared turn service with owner checks, request hashes, repeat delivery and bounded selection-specific history. Regeneration appends a turn. |
| Docs could be marked ready with parser errors or placeholders. Cleanup was fire-and-forget | File signatures, digest uniqueness within each chat, bounded parsing, explicit failure states, callback authentication and awaited storage cleanup. Duplicate detection applies to new uploads. |
| Unchecked internal file paths, unauthenticated AI endpoints and pickle metadata | Fixed upload root, shared internal authentication, namespace checks and atomic numeric matrix plus JSON persistence. No old pickle is read. |
| Repeated privileged prompt text, intent calls, cross-provider fallback and citations from every retrieved chunk | One versioned prompt, separated data, explicit provider selection, validated identifiers, numeric checks and exact labelled-row calculations. |
| Production usage export denied ordinary users. Some analyst controls remained visible | User-scoped export restored. Analyst and administrator access checks applied at the API and UI. |
| Refresh tokens stored directly, missing OAuth state and weak error isolation | Hashed refresh tokens, revocable sessions, state cookie, verified Google identity, bounded inputs and safer errors. Existing accounts require fresh login. |
| Slow or stale UI updates | Abort obsolete requests, discard interrupted replies, constrain source selections, refresh the library before closing rebuild confirmation. |
| Containers copied private state, used separate filesystems and routed to the wrong host | Allowlisted build contexts, persistent shared uploads and index volumes, configurable nginx upstream. Configuration review only. |

Removed Backend/src/utils/logger.js in favor of the existing Winston service. Removed Python-Backend/app/services/rag/audit_workflow.py and routed audits through the same evidence path. Consolidated docs/ARCHITECTURE.md, docs/SETUP.md, docs/README.md and the outdated docs/CHANGES.md inventory into the README and this report. Historical screenshots and unrelated release notes are excluded from the distribution. Retained documented external HTTP and Socket.IO entry points.

Removed direct uuid usage in favor of Node crypto. Removed unused LangChain provider and community wrappers, pandas and pdfplumber from direct requirements. The parser uses PyMuPDF, openpyxl and xlrd. Model access uses one OpenAI-compatible transport. Added explicit parser hardening, local frontend formatting tools and development-only Playwright Core. Existing role restrictions were retained.

## Verification matrix

PASS applies only to the check in the same row. API checks do not establish that all related UI controls were exercised.

| Feature or check | Result | Evidence and boundary |
| --- | --- | --- |
| Baseline | PASS | Vite build, 3 Node tests and 6 Python tests. Baseline Python needed an isolated 3.12 interpreter and pytest because the supplied environment's base executable was missing. |
| Frontend | PASS | Production build using /api/v1, ESLint and Prettier. Chrome exercised Vite development mode at 1440 × 900 and 390 × 844. |
| Node, Python, MongoDB | PASS | All started together. Real isolated writes, readback, restart of browser page and deletion. No deployment traffic. |
| Automated suites | PASS | 6 Node tests, 15 pytest tests, Ruff lint and format, Prettier checks. Node controller fixtures mock database methods and Python transport. Separate integration checks used running services. |
| Authentication | PASS | Browser registration, mismatched passwords, invalid login, successful login, refresh, logout and profile update. Password change via HTTP. Expired JWT unit check, blocked account, rejected cross-origin request and authentication rate limit. |
| OAuth and mail | BLOCKED | Invalid OAuth state rejected. No real Google callback or SMTP delivery exercised. No external mail sent. |
| Role enforcement and administration | PASS | User denied analyst and admin APIs. Disposable admin performed list, stats, health, activity, role change, suspension, reactivation, self-demotion guard and account deletion via API. |
| Admin UI and all pagination combinations | NOT TESTED | Full control-by-control browser coverage remains outstanding. |
| File upload and parsing | PASS | TXT through Chrome. PDF, CSV, XLS, XLSX multipart requests reached Ready. Empty, invalid signature and duplicate inputs rejected. Locked and corrupt PDFs failed processing. |
| Image and scan OCR | BLOCKED | PNG, JPG, JPEG and scanned PDF reached Failed with OCR disabled. A mocked image extraction returned text. No live OCR accuracy test. |
| File operations | PASS | Text preview, source excerpt, download, rename, filtering, grid, source picker, retry, rebuild, deletion and conversation cascade. Second account denied access. |
| PDF controls and spreadsheet preview | NOT TESTED | No full browser PDF paging/zoom check. Spreadsheet originals use download. |
| Conversation lifecycle | PASS | Create, persisted messages and selection, title update, search, pin, archive and restore, mode change, feedback, edit into composer, API edit/regenerate/delete, replay, changed request rejection and deletion. |
| General chat and document answers | PASS | Live Groq general generation and document question in separate smoke and browser tests. A repeat omitted a source. Added exact labelled-row recovery and verified a subsequent provider-enabled browser lookup. |
| Gemini | BLOCKED | No local Gemini key. Provider selection and timeout tested with mocks. Live unavailable-provider request produced an error with no saved assistant. |
| Streaming | PASS | Concurrent event isolation, split escaped text, and cancellation in tests. Browser received status and final results. Document claims are held until validation. |
| Socket.IO, voice, clipboard and network interruption | NOT TESTED | No independent Socket.IO client, microphone, speech output, clipboard permissions or live disconnect test. |
| Analytics, audit, comparisons and reports | PASS | Isolated analyst API returned the expected ratios, KPI rows and audit. Two documents with differing revenue produced both figures. A cited executive summary was saved and both messages read back. Initial insufficient responses led to explicit labelled-row recovery. This check does not assert every result was model-written. |
| Remaining analytics modes and charts | NOT TESTED | No full UI run for SWOT, risk, trends, company comparison, explain mode, full report generation or chart fidelity. |
| Settings, navigation, theme and exports | PASS | Chrome dark theme persisted, mobile drawer and library fit viewport, settings saved. PDF, Markdown and Word download completion and filenames verified. Usage JSON HTTP request passed. Contents and typography of exported files were not exhaustively checked. |
| Dependency checks | PASS | npm audit went from 22 backend and 17 frontend findings to zero in both. Fresh Python install and uv pip check passed. pip-audit found no remaining known issues in audited packages after updating Pillow. The CPU-specific Torch wheel was skipped by the advisory service. |
| Docker, ECS, Vercel and production reliability | BLOCKED | No Docker runtime or cloud deployment verified. Standalone Vercel config cannot provide the shared state required here. Load, restore, durable jobs and multi-instance coordination remain unverified. |

## RAG evaluation

The isolated test uses actual local MiniLM embeddings and per-document FAISS inner-product search. Only the external model is stubbed for repeatable assertions. One measured 384-dimensional probe gave similarities around 0.56 for revenue, 0.21 for current ratio and 0.002 for weather. A document-reference follow-up scored about 0.008 alone, motivating inclusion of the previous user question. Defaults of 0.15 minimum similarity, five results per document and 900/120 character chunks are starting points for this model. No universal threshold, chunk optimum or accuracy percentage is claimed.

| Query or boundary | Result | Observed check |
| --- | --- | --- |
| Revenue and net profit | PASS | ₹100 crore and ₹15 crore from the first synthetic document. Controlled provider output. |
| Revenue growth, net profit margin, current ratio | PASS | Decimal calculations returned 25%, 15% and 2×. All 13 financial API formulas had known-value tests. |
| Supporting document and explanation | PASS | Follow-up retrieval used history, retained the correct filename and referenced the original evidence. Controlled provider output. |
| Missing debt, missing operands and unrelated weather | PASS | No invented figure. Missing or insufficient evidence returned. |
| Compare two sources | PASS | Conflicting ₹100 and ₹90 crore rows retained distinct references. Mixed-unit or ambiguous computations refused. |
| Isolation and compatibility | PASS | Unselected namespace absent, model mismatch refused, missing index refused, deletion preserved the other namespace. |
| Citation and prompt boundary | PASS | Invalid IDs, fabricated page labels, uncited or unsupported numeric claims rejected in fixtures. Injected text appeared only in the untrusted message. No claim of complete resistance to malicious input. |

Remaining limits include incomplete semantic validation, table and reporting-period ambiguity, bounded character budgets rather than provider-specific token counts, variable model output and service availability. The label parser covers common statement rows. CAGR remains available through the validated formula endpoint. Numeric presence is not a proof that a figure belongs to a company or period. Multi-file cleanup can be partial after a storage fault. Back up data and verify deployment recovery before handling real financial documents.
