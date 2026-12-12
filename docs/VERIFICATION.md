# Verification report

Reviewed on 12 December 2026. The application builds and the isolated tests pass. Live integration, security, accessibility and performance acceptance remain open.

## Checks performed

| Check | Result |
| --- | --- |
| Dependencies | npm install --offline --ignore-scripts succeeded in both existing Node workspaces. This reused installed packages. A fresh network install was unavailable. |
| Frontend production build | Passed with Node 22.13.1 and Vite 5.4.21. The final verification build took 28.13 seconds. The configuration uses a direct ESM import to avoid a Windows parent-directory access error during Vite configuration bundling. |
| Development server | HTTP 200 for the root page, main JSX and main CSS using the Vite development server and project configuration. |
| Formatting | Local Prettier 3.7.4 check passed for frontend source, HTML, Vite configuration, launcher and ESLint configuration. The existing root EditorConfig remains in effect. |
| Lint | The configured npm run lint could not fetch ESLint 9. A local fallback ran ESLint 3.19 on esbuild-transformed modules and Babel binding checks on 21 source modules. It reported zero findings in that subset. This does not certify the ESLint 9 configuration. |
| Express | node --check passed for 42 backend files. The running Express application returned 200 for health and authentication options. Anonymous document library, model list and admin statistics requests returned 401. |
| Backend tests | Three Node tests passed using isolated model and provider substitutes. They check ownership of documents and ratings, unavailable selections, forwarding of the selected provider and namespaces, streamed events and retry without an extra model call. |
| Python | All 28 application modules compiled under Python 3.13.5. Three standard-library tests passed for JSON escape boundaries, concurrent stream isolation and cancellation. The bundled Python 3.12 environment references a missing interpreter. A separate offline dependency install could not resolve FastAPI from cache. |
| Private data | Exact-value scan of frontend source and production output against 21 distinct configured values of at least eight characters found no matches. This is a targeted check, not an exhaustive secrets audit. Original private configuration files were hash-checked. |
| Existing tests | No pre-existing application test suite or test script was found in the supplied source. The new suites live under Backend/tests and Python-Backend/tests. |

## Browser review

Headless Chrome loaded the optimized build over loopback. An isolated HTTP fixture supplied test-only session, document, chart and streaming events. It was outside the shipped app. External requests were blocked. The screenshots show a test identity. Inter falls back to the system font when web fonts are unavailable.

The review checked 320, 375, 390, 768, 1024, 1280, 1440 and 1920 pixel widths. The first pass caught a 16 pixel chart overflow after resizing to 320 pixels. After adding containment and retesting, no horizontal overflow was detected in the measured page and shell containers for chat, thread, library, chart, settings, comparison, reports, admin, usage or login. Both themes were checked on the welcome screen at each width. Other routes were sampled across the two themes.

The interaction run covered sign-in, the registration form, sign-out, sidebar collapse and expansion, mobile drawer, themes, provider selection, a suggested prompt, new chat, partial and final text, stop and retry, history reopening, a source excerpt and text preview, list and grid views, multipart upload, a processing-to-ready transition, a rendered chart and offline feedback. No application console errors or uncaught browser exceptions were recorded during the final run. The test used a software-rendered browser. It did not exercise physical mobile keyboards, all menus or all destructive operations.

Chrome reported a 204 ms first contentful paint in one local fixture run. This single observation is environment-specific. The main build includes separate React and MUI chunks. Recharts, Markdown and document export libraries load in separate chunks. Lighthouse was unavailable in the offline npm cache. No baseline improvement or field Core Web Vitals result is claimed.

## Remaining integration work

- Install the pinned Python dependencies under a compatible interpreter. Run the real login, upload, extraction, OCR, embedding, FAISS, query, citation and saved-history sequence on disposable data. Test actual Groq and Gemini output, provider fallback, cancellation and proxy buffering. These calls were not made against a live service.
- Verify Google redirects, SMTP delivery, registration and reset links, roles, account changes and admin actions with dedicated test accounts. No live MongoDB writes, credential changes or external mail were requested by the verification harness.
- Check PDF page navigation in target browsers. Native PDF support varies. Inline previews cover PDF, browser-supported images and text. Excel files can be downloaded and retrieved text can be inspected through citations. XLSX extraction can include sheet names on new uploads. Existing indexes may lack them. The original parser does not supply dependable cell coordinates or PDF bounding boxes.
- Only the streaming chat route uses the model selector. Reports and analytics use the existing enterprise service defaults. Incremental output depends on provider streaming and a parseable answer field. Some responses may arrive together. Processing stages are sampled from callbacks and brief stages can be skipped. No fictitious percentage is used for AI work.
- Charts use returned numerical series. KPI period filtering is available when periods are supplied. Source references are retrieved evidence and generated numbers can be incorrect. Some financial details are available only as narrative or structured downloads. Unavailable service-level telemetry, self-service account deletion, avatar upload, remote session control and email verification are not presented as working settings.
- Test contrast with final fonts, keyboard-only flows, screen readers, PDF and office exports, large libraries, accessibility, concurrency across multiple Express replicas, load and recovery. The running-request guard is process-local. No independent security review or accessibility certification was performed.

## Private delivery

The original deployment manifest ecs-deployment.yaml contains the configured MongoDB URI. It is preserved under the deployment constraint. Keep the entire package private. Move the value to deployment secret management and review previously distributed copies before publishing anything. The private ZIP is a standard unencrypted local archive. It includes original environment files and the vision service credential file. MongoDB data, user uploads and FAISS indexes are not part of the ZIP and were left in place.
