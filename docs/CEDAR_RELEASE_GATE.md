# Cedar redesign release gate — December 2026

Draft PR #19 is an implementation branch, not a production release. Preserve current main and avoid unverified availability claims.

## Required before merge/deploy
- Exact-head GitHub build (TypeScript, chess rules, provider fixtures, public metadata, contrast, offline browser widths) and security review; investigate actionable reviewer findings.
- Verify Vercel preview Ready, route HTTP responses, public links, actual 2D/3D labels, gameplay both sides, coached opponent/reset/undo, mobile layout, auth redirect, support navigation, chat persistence and credit error handling. CI fixture success is not signed-in production proof.
- Apply pending SQL only after backup/restore rehearsal, isolated regression and review: private owner Ultra, external username associations. Verify role and consent boundaries, account export/delete, correct ownership and transaction accounting. Preserve disabled paid plans.
- Verify actual provider pricing records, cost policy and model entitlement. Owner Ultra reuses Master accounting limits, does not override global limits. Verify active wallet and signed-in retrieval. Do not expose credentials.
- Audit existing GCP resources and costs before any paid call. Preserve Stockfish; verify pinned Kokoro and Chatterbox T4 endpoints, private identity, female reference rights, GPU shutdown lifecycle, actual audio and no duplicate charges. Respect existing cumulative $50 setup and $30/month target. Do not enable neural voice until canaries pass.
- Confirm all changed pages and auth states, accessibility and responsive rendered comparisons against approved Stitch export. Initial training is limited; OAuth, auto sync, advanced diagnostic grading, durable cross-device chat conflict handling and complete design parity remain follow-ups.
- Production smoke tests and rollback plan; no formal version tag or announcement until verified. Keep upcoming work on Roadmap, not historical releases.

## Deployment note
The /status route is an informational page, not a live uptime monitor. /503 is a noindex fallback template; actual HTTP 503 must be sent by the failing service or hosting maintenance mechanism. No change to the 10-function architecture. No paid calls or SQL application in Phase 8.

### Integration audit checkpoint
Six prior Copilot findings addressed in source: active account abort, durable same-device deletion retry, shared difficulty selector, pending SQL daily grant idempotency including legacy keys, uncertain voice bound, and isolated pending migration regression coverage. Exact-head CI must demonstrate these tests pass. No hosted writes. Cross-device deletion race and actual backup restore still outstanding. Copilot quota exhausted; independent review required.

### Owner decision, December 1
Owner waived full backup/restore for targeted migrations; external account storage applied and verified. Ultra helper corrected for hosted permissions, pending exact-head test. Added sign-out to home, account settings, Coach Arena, admin, support, hub and game options. Fixture tests verify callbacks; live session revocation remains to test.

### Provider compatibility checkpoint
Legacy `/api/ai` server unchanged from main, preserving existing VITE_* key/model configuration and provider endpoints. New metered `/api/coach` and account/admin readiness share server-only Groq/OpenRouter legacy key fallback, optional dedicated overrides, and Vertex ADC request helper (also used by research). No new keys created, no arbitrary legacy model selection in metered Coach, no API calls, no rates or flags enabled. Gemini registry retains logical provider `gemini` for compatibility with existing DB constraint; actual Coach transport is Vertex. Verify Vertex model availability, IAM/ADC on Vercel, and Vertex-specific pricing before enabling. Research has separate `vertex` accounting category; evaluate combined provider cap before enabling both. Legacy gameplay remains outside metered Coach cost accounting, so provider-side caps/rotation and client-bundle exposure review remain required. Browser type declarations for unused legacy secret names removed; not evidence of historical bundle safety.
