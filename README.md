# FinChat AI

FinChat AI connects financial documents, conversational analysis and source review in a single React workspace. The application uses Express and MongoDB for identity and persistence, and FastAPI, LangChain and FAISS for document retrieval and AI generation.

[Setup](docs/SETUP.md) · [API contracts](docs/API.md) · [Verification and limitations](docs/VERIFICATION.md) · [File and dependency changes](docs/CHANGES.md)

![FinChat AI on desktop, with an isolated test account](docs/screenshots/chat-1440.png)

## Start here

Use the [setup guide](docs/SETUP.md) to install dependencies and start MongoDB, FastAPI, Express and Vite. Run each service from its own directory. Keep the delivered environment files private. The private archive also contains a service credential file and deployment configuration. Never publish the archive, commit its contents wholesale, or use a private environment file as a frontend asset.

## A demonstration workflow

1. Sign in or register. Choose **New chat** and use **Attach** to upload a non-sensitive report. The sample in [docs/DEMO_SAMPLE.txt](docs/DEMO_SAMPLE.txt) is also suitable for a demonstration.
2. Wait for **Ready**. Use the document selector to limit the context. Ask for the figures behind a specific conclusion. Select **Document analysis** for a document-only question.
3. Open **View sources** to inspect retrieved excerpts. Check the original and units before relying on an answer. A source is evidence retrieved for a response, not proof of every generated claim.
4. Use **Document Library** to select sources across chats. Run **Financial Analytics** or **Compare Documents**. Use **Reports** for saved, sourced reports and summaries.
5. Find previous work with Ctrl+K or Cmd+K. Pin a conversation or move it to the archive. Editing and regenerating append new turns to preserve earlier answers.

## Project map

| Directory | Responsibility |
| --- | --- |
| Frontend/src/components | Shared shell, navigation, common controls and report downloads |
| Frontend/src/features | Auth, chat, documents, financial analysis, reports, settings and admin |
| Frontend/src/contexts and theme | Session state, appearance, MUI palette and CSS tokens |
| Frontend/src/utils/api.js | Cookie-aware Axios client, token refresh, progress and cancellation |
| Backend/src | Authenticated API, permission checks, storage, AI proxy and legacy Socket.IO |
| Python-Backend/app | FastAPI, parsers, OCR, embeddings, vector retrieval and model workflows |
| docs | Setup, reference, screenshots and verification |

## Quality checks

Run these commands from the indicated directories. The frontend lint and formatting scripts use npx and require a populated cache or registry access.

| Directory | Commands |
| --- | --- |
| Frontend | `npm run lint`, `npm run format:check`, `npm run build` |
| Backend | `npm test` |
| Python-Backend | `python -m unittest discover -s tests` |

The screenshots use a test account and contain no user financial data. More views are available for [mobile](docs/screenshots/chat-390.png), [dark desktop](docs/screenshots/dark-1440.png), [dark mobile](docs/screenshots/dark-390.png), [mobile navigation](docs/screenshots/drawer-390.png) and [sign-in](docs/screenshots/login-1440.png).

## Before deployment

Keep FastAPI on a private service network. Verify webhook authentication, the shared upload path, persistent storage, OAuth redirects, email delivery, cookie policies, reverse-proxy buffering and service timeouts. Confirm data retention, backups, provider privacy terms and access controls for your deployment. See the [verification report](docs/VERIFICATION.md) for the boundaries of local testing.
