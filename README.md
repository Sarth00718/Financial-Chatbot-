# FinChat AI

FinChat AI answers questions about financial documents, previews cited evidence and saves conversations. Analysts and administrators can compare sources, review metrics and save reports. Use synthetic data for demonstrations.

## Service boundaries

| Directory | Responsibilities |
| --- | --- |
| Frontend | React, Vite, Material UI, Tailwind, React Router and Recharts. Features live in src/features. Shared navigation, authentication and theme use components and contexts. src/utils/api.js handles HTTP, session refresh and NDJSON. |
| Backend | Express, Socket.IO and Mongoose. Routes and middleware enforce session, role and input checks. Controllers coordinate MongoDB records. The chat and AI services resolve owned documents, handle provider calls through FastAPI and verify citations. |
| Python-Backend | FastAPI, Pydantic, PyMuPDF, spreadsheet and OCR parsing, LangChain splitting, MiniLM embeddings, FAISS search, Decimal calculations and model communication. Trusted instructions are in app/core/prompts.py. |

## Local setup

Use Node 22.13 or later in the 22.x line, Python 3.12 and MongoDB. Run npm ci separately inside Backend and Frontend. In Python-Backend create and activate a fresh virtual environment and run the following commands.

~~~sh
python -m venv .venv
# PowerShell
.\.venv\Scripts\Activate.ps1
# POSIX shells can use source .venv/bin/activate instead
python -m pip install -r requirements.txt
python -m pip install pytest ruff
~~~

Use the example configuration in each directory as a reference. Never overwrite a private file. Environment variables supplied to the process take precedence. On Windows, a copied virtual environment may point at an interpreter that no longer exists.

- Set MONGODB_URI to a dedicated database, CORS_ORIGIN to the exact browser origin and FRONTEND_URL to the public UI. Use distinct randomly generated JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values. Use at least 32 random bytes per secret.
- Set WEBHOOK_SECRET to the same independent random value for Node and Python. A blank value prevents startup or internal access. No VITE variable may contain a secret.
- For a single host, use PYTHON_SERVICE_URL=http://127.0.0.1:5000, NODE_WEBHOOK_URL=http://127.0.0.1:8000, BACKEND_URL=http://127.0.0.1:8000 and VITE_API_URL=/api/v1. Node and Python must see originals at the same absolute UPLOADS_DIR. Defaults resolve to Backend/uploads for a source checkout. Use a writable persistent VECTOR_STORE_PATH.
- Configure DEFAULT_PROVIDER as groq or gemini, with its API key and a model available to that account. Automatic uses the configured default only. Changing the selected model changes which external service receives the question, bounded history and selected passages. See [Groq models](https://console.groq.com/docs/models) and [Gemini compatibility](https://ai.google.dev/gemini-api/docs/openai). No automatic cross-provider failover is used.
- Optional OCR_PROVIDER values are disabled, ocr_space or google_vision. Enable one only with appropriate user consent and the matching OCR_SPACE_API_KEY or GOOGLE_VISION_API_KEY. Scanned pages and image uploads require this integration. Text PDFs do not trigger image descriptions.
- Google OAuth requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and the registered GOOGLE_REDIRECT_URI ending in /api/v1/auth/google/callback. SMTP recovery uses EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS, EMAIL_FROM, EMAIL_SECURE and FRONTEND_URL.

Start MongoDB, then open separate terminals in each service directory.

| Directory | Command |
| --- | --- |
| Python-Backend | python -m uvicorn app.main:app --host 127.0.0.1 --port 5000 --no-proxy-headers |
| Backend | npm start |
| Frontend | npm run dev -- --no-open |

Open http://localhost:5173. The first document needs a cached sentence-transformers/all-MiniLM-L6-v2 model or a network download. Check /health on Python and /api/v1/health on Express. Liveness does not verify model access. New accounts are regular users. Assign privileged roles through an existing authorized administrator.

## Tests

| Directory | Commands |
| --- | --- |
| Frontend | npm run lint, npm run format:check, npm run build, npm audit |
| Backend | npm test, npm audit |
| Python-Backend | python -m pytest tests -q, ruff check app tests, ruff format --check app tests |

The retrieval test uses real local embeddings and a controlled provider. For Chrome tests point all three services at disposable storage, disable outbound test email and run Vite with the API proxy. Set TEST_ORIGIN to the local 127.0.0.1 browser origin, allow that origin in Express and set ISOLATED_TEST=yes. Run npm run test:browser in Frontend. Set TEST_LIVE_PROVIDER=groq only with a dedicated Groq configuration to exercise a synthetic question. The test creates disposable accounts. Do not target existing data.

## Deployment and upgrades

- The source ZIP excludes private files, runtime data, the legacy ECS template, its push workflow and the incompatible standalone Vercel configuration. The tracked ECS template and Vision key in the original checkout require incident remediation before publication. Do not deploy or push that checkout until exposed secrets are revoked, history is reviewed and the deployment workflow is secured.
- For local Compose set WEBHOOK_SECRET in the launching shell and supply the two service environment files. Run docker compose up --build. Use http://localhost:8080. Compose uses development settings and named volumes. It retains the existing Mongo image for data compatibility. Validate a supported database upgrade separately before production.
- For a hosted deployment build the three images, set API_UPSTREAM to the Express host and port for nginx, terminate TLS and expose only the frontend. Set NODE_ENV=production, configure secure cookies, exact CORS origins and TRUST_PROXY_HOPS only for a known proxy chain. Keep MongoDB and FastAPI private. Use protected shared storage for uploads, a persistent index volume, backups and encryption. Install the embedding model before accepting traffic. Test restore, callback access and timeouts.
- Start with one Express process and one Python worker. In-flight turns and index locks are process-local. Processing is in-process and interrupted jobs may need a retry after the 30-minute stale timeout. File and database changes are not one atomic transaction.
- Sign in again after upgrading. Refresh tokens are now hashed. The current session replaces the previous one. Existing users and messages do not need a database reset. The new duplicate-content index is partial and excludes historical records without a digest.
- Old pickle indexes are never loaded. Back up originals and indexes. In Document Library use the file menu and choose **Rebuild index** for legacy, missing or incompatible indexes. This reads the original and writes a separate flat.npz. No bulk migration runs. An index is usable only with its configured embedding model and dimensions.
- Verify figures against originals. Table reconstruction, currency formatting, entity alignment and period interpretation can be incomplete. Automatic ratios require explicit, compatible labels. Citation validation checks identifiers and numeric presence. It cannot prove every natural-language claim or eliminate prompt injection.

See the [API contract](docs/API.md) and [verification report](docs/VERIFICATION.md).
