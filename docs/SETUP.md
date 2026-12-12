# Local setup

Use Node.js 20 or 22 with npm, Python 3.11 or 3.12, and a reachable MongoDB instance. Allow space for Python packages, embedding model files and local FAISS indexes. Initial installation and model downloads need network access.

The private package includes the original configuration files. **Do not overwrite them.** In a fresh source-only checkout create missing .env files from their matching examples and supply your own configuration. Examples can omit optional variables. Never copy backend secrets into Vite environment variables. The existing project archive includes no installed dependencies, database dump, upload data or vector indexes.

## Configuration checklist

| Service | Settings to verify |
| --- | --- |
| Frontend | VITE_API_URL is the API base including /api/v1. A relative base uses Vite's proxy. BACKEND_URL can set the development proxy target. VITE_BACKEND_ORIGIN is optional for Google sign-in. |
| Backend | PORT, NODE_ENV, MONGODB_URI, CORS_ORIGIN, FRONTEND_URL, CLIENT_URL, PYTHON_SERVICE_URL, JWT_ACCESS_SECRET and JWT_REFRESH_SECRET. Check both token expiry settings. |
| Optional authentication | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and the authorized Google callback ending in /api/v1/auth/google/callback. Verify GOOGLE_REDIRECT_URI where used. Recovery requires the email host, credentials, sender and FRONTEND_URL. |
| Python-Backend | NODE_WEBHOOK_URL is the Express origin without the API suffix. Check GROQ_API_KEY, LLM_MODEL, optional GEMINI_API_KEY and GEMINI_MODEL, OCR settings, EMBEDDING_MODEL and VECTOR_STORE_PATH. |
| Processing callbacks | Set the same WEBHOOK_SECRET on the two server processes for authenticated callbacks. The existing development fallback without a secret is limited to localhost. |

Use the same hostname throughout local browser testing. The services need access to the same upload files at the same absolute paths. Changing the embedding model can invalidate existing indexes. Back up MongoDB, Backend/uploads and Python-Backend/vector_store together before moving data or changing models.

## Start the services

Start MongoDB first or confirm that the configured instance is reachable. Use three terminals starting in the FinChat-AI directory.

### 1. Python AI service

Create a new environment if the bundled local interpreter is not usable. Use an unused directory name and keep any existing venv.

```powershell
Set-Location Python-Backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 5000
```

On macOS or Linux, use python3.12 -m venv .venv and .venv/bin/python instead of the Windows launcher and executable. If py is unavailable, use the absolute path to a compatible Python installation. Match the port to PYTHON_SERVICE_URL. OCR support depends on the chosen engine and system packages.

### 2. Express API

```powershell
Set-Location Backend
npm ci
npm run dev
```

The default API health check is [Express health](http://localhost:8000/api/v1/health). Check the terminal for a database connection. A working HTTP health endpoint alone does not verify model access.

### 3. Browser client

```powershell
Set-Location Frontend
npm ci
npm run dev
```

Open [the local app](http://localhost:5173). Use npm run build for the optimized frontend and npm run preview for static review. For authenticated testing, use development mode or a reverse proxy with the API route configured. The preview server alone may lack the development proxy.

## Verification and troubleshooting

- If processing remains pending, verify the shared file path, FastAPI process, embedding model download and webhook URL and secret. A failed file can be retried from its menu.
- When there is no model menu, check FastAPI initialization and the authenticated models route. Automatic mode uses the existing server routing. A manual model preference applies to streaming chat.
- A reset link is time limited and requires working SMTP. Configure valid mail credentials before relying on it. Password reset does not revoke already-issued short-lived access tokens.
- For missing charts, check that a ready source actually contains numerical data. Results depend on what the provider extracts and returns.
- For a container deployment, check persistent volumes, internal hostnames and proxy routes against the actual network. The original deployment definitions are preserved. They require a separate review before use.
