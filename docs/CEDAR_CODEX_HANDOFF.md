# CEDAR CHESS — COMPLETE CODEX WEB IMPLEMENTATION RUNBOOK

**Version:** 2026-11-30, verified against the connected GitHub repo, actual Supabase tables, and the documented current GCP endpoint.
**Your job:** finish the *remaining* integrations and supply a proven go/no-go release report. This is an actionable engineering task, not a generic wishlist.

## 1. Exact repository, branch, owners and product boundary

- Repository: **MAVIS-creator/Chess-game** — https://github.com/MAVIS-creator/Chess-game
- Existing draft PR: **#17** — https://github.com/MAVIS-creator/Chess-game/pull/17
- Existing branch: **feature/cedar-coach-classroom**. Start from this branch or a task branch based on it. Do not start from main, create a replacement application, close PR #17, or open an unrelated competing PR.
- Framework: Vite + TypeScript + Three.js + chess.js frontend, Vercel server functions, Supabase Auth/Postgres, Stockfish 19 on existing GCP Cloud Run with browser WASM fallback.
- **Main product:** Cedar Chess Play remains a free, complete standard chess game. **Coach Arena:** optional training mode, not a rebrand of the entire site.
- Already built: separate white/green/blue Home/Login/Signup, responsive Play HUD, Account Hub (Overview, Billing, Progress, Library, Notifications, Rewards, Privacy, Help), site-wide Owner/Moderator/Support Admin and customer support appeals. Keep the current visual identity: white #fff, Cedar green #127d55, blue #1768ab, ink #153f57. Keep chess pieces unchanged. Normal text contrast >=4.5:1.
- Use the **existing** database. Supabase project ID: **krhayreuszwjdvwwwbmf** (eu-west-1). Do not create new Supabase projects or replace table names.
- Existing Stockfish endpoint in Vercel environment example: **https://chatgpt-stockfish-567370443508.us-central1.run.app**. It exists in *an* GCP project with project number **567370443508**; actual project ID and accessible owner identity are still to be verified. Don't create a second costly engine.
- Codex Web environment is NOT automatically signed in to Google Cloud simply because the user has a browser session. See **docs/CEDAR_GCP_VOICE_EXECUTION.md** and **scripts/cedar-gcp-preflight.sh**.

**First commands, no paid resources:**

~~~bash
git status --short
git remote -v
git fetch origin
git branch -a
# Reuse Codex's existing PR/task checkout if it is already on PR #17.
# Otherwise, start from origin/feature/cedar-coach-classroom.
npm ci
npm run build
bash scripts/cedar-gcp-preflight.sh
~~~

Record the commit SHA, test result and any GCP auth blocker. If preflight reports missing gcloud, install the official CLI as described in the GCP guide. If auth is missing, continue code/tests and report the blocker; NEVER invent a logged-in GCP identity or request secrets in a PR. Use Cloud Shell or authorized WIF when the owner grants access.

## 2. Actual services and file inventory (inspect before modifying)

| Component | Current source of truth |
| --- | --- |
| Vercel authenticated chess proxy | api/engine.js |
| Regular chess move commentary | server/cedar/ai.js |
| Authenticated Coach Arena LLM, Stockfish grounding and credit reservations | api/coach.js |
| Current server-owned plan, model, wallet, bank settings | server/cedar/_coachData.js; server/cedar/coach-account.js |
| Model/plan/usage database functions | Supabase public.coach_reserve_ai; public.coach_settle_ai and related tables |
| Browser Talk preview (NOT neural streaming) | src/coach/coachLiveVoice.ts |
| Coach UI, voice/model controls and PGN study | src/coach/CoachClassroom.ts |
| Browser/GCP engine | src/engine/stockfish.ts |
| Coach saved chats and cloud archive | src/coach/coachHistory.ts; coachCloudHistory.ts |
| Cedar completed game auto archive | src/coach/cedarGames.ts; cedar_coach_game_archive |
| Chess.com/Lichess imported games | src/coach/importedGames.ts; server/cedar/coach-games.js |
| Theory RAG retrieval | server/cedar/coachTheory.js; server/cedar/coachKnowledge.generated.js |
| PDF-to-RAG developer preparation | scripts/prepare-coach-theory.py; docs/COACH_ARENA_THEORY_PIPELINE.md |
| YouTube metadata search | server/cedar/coach-videos.js |
| Bachs/manual payment | api/coach-payments.js; api/coach-bachs-webhook.js; api/coach-admin-payments.js |
| Admin, staff RBAC, user support | api/cedar-admin.js; server/cedar/_cedarAdmin.js; server/cedar/cedar-support.js |
| User Account Hub | server/cedar/cedar-hub.js; src/hub/* |
| Security and user access checks | server/cedar/_auth.js; server/cedar/cedar-access.js |
| Vercel feature flags / deployment | .env.example; vercel.json |
| Google Cloud runtime guide | docs/CEDAR_GCP_VOICE_EXECUTION.md |
| Design rules and release checklist | docs/CEDAR_DESIGN_SYSTEM.md; docs/CEDAR_REMAINING_RELEASE_CHECKLIST.md |

This map is deliberate: Codex must inspect the current code paths and correct real issues, rather than regenerate existing user pages or duplicate Cloud SQL. Do NOT run migrations that overwrite existing Supabase settings.

## 3. EXACT chosen models; don't improvise an unapproved replacement

### 3A. Chess calculations
- **Stockfish 19**, existing GCP Cloud Run + pinned Stockfish 19 browser WASM, is authoritative for board evaluations. chess.js validates legal moves. Existing Syzygy endpoint is authoritative only when it actually returns an exact tablebase result. Always attach engine version, depth, PV, FEN and "verified"/"not verified" metadata where appropriate.
- All hard tactical conclusions require engine evidence; user-controlled bestMove is not proof. Do not substitute a conversation model for Stockfish.
- The existing Cedar game opponent can automatically send completed signed-in games to Coach Arena; do not duplicate the game archive or re-import its entire history on every turn.

### 3B. Text coach (provider API — not downloaded to GCP)
The **actual current coach_models rows** were inspected in the existing Supabase project:

| Key | Provider / exact model | Minimum tier | Cost in Cedar credits | Enabled now |
| --- | --- | --- | --- | --- |
| cedar-lite | Groq / openai/gpt-oss-20b | Lite | 1 | YES (registered, endpoint still COACH_AI_ENABLED=0) |
| cedar-flash | Gemini / gemini-2.5-flash | Advanced | 2 | NO |
| cedar-deep | OpenRouter / openai/gpt-4.1-mini | Advanced | 3 | NO |
| cedar-master | OpenRouter / openai/gpt-4.1 | Master | 6 | NO |

Use these keys and server-side model allowlists. **Do not download GPT-OSS-20B or 120B onto a GPU at Cedar's expense.** Groq hosts the Lite model. Advanced/Master must remain disabled until owner approval, provider availability is confirmed, and measured cost checks pass. Gemini REST support currently exists in api/coach.js; **Vertex AI + grounded Google Search is not yet the same as current Gemini calls**, and is a separate gated integration. Don't claim Vertex grounding works without a verified response.

### 3C. Spoken coach, separate from chess/text models
- Primary **model to download/test on GCP**: **ResembleAI/chatterbox-turbo (Chatterbox-Turbo 350M)**, an expressive English text-to-speech model supporting audible [laugh] and [chuckle]. The upstream Chatterbox project says it has been retired/no longer maintained since August 2026; review licensing and maintenance before production. A legitimate owner-supplied female reference clip or licensed base voice is required.
- Cheaper backup candidate: **hexgrad/Kokoro-82M**; test latency/quality/license before use. Browser SpeechSynthesis + SpeechRecognition remain the no-GPU Lite fallback.
- Optional speech-to-text: Groq **whisper-large-v3-turbo**, only with a separate metered/validated usage budget. Groq STT/Orpheus is not "unlimited free S2S".
- The user's goal is **real live voice conversation** with listening, replies, interruption, cancellation and a natural expressive female voice—not just reading text "haha"; current CoachLiveVoice is a browser turn-taking preview, not a full-duplex neural voice session.
- **Full model download, gcloud CLI auth/install, L4 staging and pricing commands:** docs/CEDAR_GCP_VOICE_EXECUTION.md. Follow that file, not random YouTube tutorials or imaginary GCP service names.

## 4. Plan selection — existing actual limits versus proposed marketing limits

Current verified Supabase coach_plans rows (live DB config, premium sales OFF):

| Tier | AI messages/day | Deep reviews/day | Voice allowance/day | Daily credit grant | Enabled |
| --- | ---: | ---: | ---: | ---: | --- |
| Lite | 8 | 2 | 0 sec enhanced voice | 10 | YES |
| Advanced | 50 | 10 | 1,800 sec (30 min) | 110 | NO |
| Master | 100 | 25 | 5,400 sec (90 min) | 360 | NO |

Existing global AI call ceilings: **50 requests/day, 750 requests/month, presently 0 used**. These are REQUEST counts, not dollars.

An earlier PRODUCT PROPOSAL spoke of **20/150/400 messages/day**, **2/15/50 PGN reviews/day**, and **10/60/180 voice minutes/day**. Those values are *not* what the actual Supabase rows enforce today. **Do not market them, increase them, or silently turn them on.** Produce a side-by-side plan economics table and recommend safe caps based on measured costs, then let the owner approve plan changes through secured administration. Do not call any plan "unlimited".

Required model gating per request: authenticate Supabase JWT -> reject suspended user -> resolve enabled plan/valid entitlement -> verify allowed model and credit cost from DB -> check durable per-user usage and active concurrency -> reserve wallet credits/estimated USD cost atomically -> call approved provider -> parse usage -> settle or refund -> write audit metadata. All provider keys remain server-only. For streaming/disconnects, guarantee reservation settlement and no double-charging. Limit total active voice generation per user and globally.

## 5. Cost containment: owner targets roughly USD $30/month, NOT unlimited compute

Cost is part of correctness, not a later nice-to-have. **Default position: every new billable feature OFF.**

### Feature flags and baseline
- COACH_AI_ENABLED=0 -> disables optional paid conversational LLM; chess and basic Coach Arena remain available.
- COACH_MANUAL_PAYMENTS_ENABLED=0; bank settings start disabled/empty; no fabricated bank number.
- COACH_BACHS_CHECKOUT_ENABLED=0; COACH_BACHS_LIVE_ENABLED=0.
- CEDAR_ADMIN_CONFIG_WRITES_ENABLED=0 -> prevents changing costly plans/models/prices while testing.
- Premium models/tiers disabled in DB; rewarded ads and neural voice not yet activated.
- Keep any new flags such as COACH_NEURAL_VOICE_ENABLED=0, COACH_VERTEX_GROUNDING_ENABLED=0, COACH_REWARDED_ADS_ENABLED=0, COACH_PRIVATE_GPU_ENABLED=0. New server routes must return a meaningful inactive/fallback response if disabled. No surprise GPU startup.

**Do not use a permanently running GPU/VM for Chatterbox.** NVIDIA L4 Cloud Run needs at least 4 vCPU/16 GiB; scale-to-zero, min instances 0, max instances 1 for any approved staging test, no public unauthenticated endpoint. An indicative GPU+CPU+memory active-hour example exceeds $1/hour; always-on would exceed $30/month by a large margin. Confirm current region and billing plan.

### Durable USD spend control (must be implemented before enabling voice)
- The existing public.coach_global_ai_budget has daily/monthly **request counters**, not a dollar hard stop. Do NOT rename a request cap "cost cap".
- Implement a private server-owned integer **micro-USD or microcent** metering/reservation ledger (or extend an existing equivalent after inspection) with atomic daily/monthly caps, per-provider/user, concurrency and idempotency. Do not let browser-supplied cost/credits override it. Use current provider-rate snapshots and conservative over-reservation; settle real token/audio/GPU consumption and release unused reservations. Log model version, provider, user, request_key, input/output tokens, audio seconds, GPU execution seconds (when known), cache status and success/failure.
- If precise provider costs cannot be determined, treat estimated worst-case cost as higher, deny above threshold and keep feature disabled. Logs must not contain prompts, JWTs, raw audio or account numbers.
- Set owner-approved near-$30 total budget with an emergency reserve, plus provider-specific limits. Google Billing budget alerts are notifications, NOT a reliable hard stop. Add explicit kill switches; if the hard-cap ledger or provider rate lookup is unavailable, do not call the paid provider.
- Measure and compare 10/50/200/300 active users, with actual message and voice workloads rather than assuming all monthly allowances are used safely. Account for existing Stockfish, Vercel, Supabase, data egress, logging, storage, transaction fees and GPU warmup.

### Cache design — retain correctness, avoid cross-user leaks
Implement key hashing/TTL and observability first; use existing storage where enough. No Redis/Memorystore/Cloud SQL service just to add a cache unless proven cost-effective and approved.

| Cache layer | Suggested key (server-controlled) | Initial TTL / scope | Rule |
| --- | --- | --- | --- |
| Stockfish evaluation | canonical FEN including side to move, castling and en-passant + engine build + depth/time class + MultiPV | 30–120 minutes | Preserve actual PV/depth and legality; do not claim fresh analysis on stale result. Avoid incorrect repetition/50-move assumptions. |
| Syzygy exact result | complete tablebase-specific position incl. side to move, rights and relevant rule state + tablebase version | up to 30 days | Cache only explicit exact WDL/DTZ responses, never approximate engine guesses. |
| RAG passage selection | corpus revision/checksum + normalized topic/query/level | 6–24 hours | Cite author/book/page/license; never cache unreviewed or revoked sources. |
| YouTube/public web result | validated search query + region + safe-search filter + provider response | 1–6 hours | Identify link as fresh/cached; verify links/metadata before display; cache only public metadata. |
| Reusable scripted TTS | explicit licensed fixed phrase + allowed voice ID + engine version/parameters | up to 24 hours | Shared cache ONLY for public fixed phrases. No caching private user dialogue across users. |
| Conversation/state | user UUID + conversation UUID, explicit consent | private persistent DB | This is NOT a shared public cache; allow deletion and export. |

Batch only compatible tasks: for PGN review collect legal positions, de-duplicate repeated FEN analyses, cap total plies and engine-seconds, analyze first a bounded high-interest subset, return progressive results and allow cancel. Server queue with max inflight analyses and fair per-user budgets. Do not send every position from a 200-move game to expensive Cloud Run or a paid LLM.

**Caching should reduce redundant compute, not bypass credits/limits for a new account or leak a previous player's conversation.** For each cache, report hit/miss, avoided provider calls, stale protection and observed cost savings.

## 6. Implementation work order, precise acceptance tests

### Phase 0 — preflight (read-only)
- [ ] Checkout correct branch, inspect code inventory above and run npm ci, npm run build.
- [ ] Check Supabase role/limits/model table status through connected project; do not wipe/migrate without diff.
- [ ] Check gcloud availability and identity via scripts/cedar-gcp-preflight.sh; install official CLI if missing; if authentication cannot be completed in Codex Web, document Cloud Shell/WIF handoff.
- [ ] Inspect existing Stockfish service and resource settings before ANY changes. Do not redeploy it.

### Phase 1 — secure cost/routing infrastructure (code + tests)
- [ ] Implement durable USD cost/concurrent voice usage reservations with atomic lock and idempotency, without regressing existing coach_reserve_ai/coach_settle_ai. Charge/refund correctly on success, timeout, cancellation and retry.
- [ ] Implement tiny, clear feature flags (off by default) for enhanced voice, Vertex research and ads.
- [ ] Implement server-side model selection strictly according to enabled coach_models/min_tier; reject disabled model, exhausted credits, suspended user, and mismatched plan. Do not trust browser model requests.
- [ ] Add cache primitives and metrics for engine/RAG/public video queries; test stale keys and personal-data isolation.
- [ ] Test one session with two tabs and a credit race. Verify correct fallback when GCP/Groq/Supabase are unavailable.

### Phase 2 — grounded chess conversation and learning
- [ ] Retain legal chess.js board, FEN/PGN replay, existing Stockfish 19 and Syzygy flow. Confirm server-side engine eval/annotated PV is actually used in LLM context; do not label a client move "engine best".
- [ ] Align responses with user-selected level and four styles: Friendly, Playful, Professional, Strict. Teaching mode gives hints; analysis mode gives accurate evaluated explanation. Don't reveal chess game spoilers automatically in ongoing competitive games.
- [ ] Select retrieved chess-theory passages with transparent source IDs and cite genuine author/title/page. For mistakes, highlight threats, missed tactic, opponent response, and alternatives with engine checks.
- [ ] Preserve opt-in student strengths/weaknesses/mistakes memory in coach_memories; record origin/provenance, merge duplicates cautiously; require consent and ensure Privacy & Data delete/export are honored. Do not store memories when disabled.
- [ ] Run factual chess tests: Scholar's Mate, Fool's Mate, legal castling, en passant, promotion, pinned piece, fork, basic rook endgame, exact supported Syzygy position, ambiguous PV. No unverified winning-% claims.

### Phase 3 — developer-only licensed chess-theory PDFs to RAG
- [ ] Review docs/COACH_ARENA_THEORY_PIPELINE.md and scripts/prepare-coach-theory.py.
- [ ] Assemble a manifest ONLY from genuinely public-domain or owner-licensed materials. If no authorized sources are supplied, do not download arbitrary copyrighted books or fabricate corpus coverage. Keep Cedar original notes as fallback.
- [ ] Parse locally with pypdf, deduplicate normalized passages, preserve PDF page and source URLs, mark low-confidence/scanned/diagram-dependent pages for manual review. Verify SAN/PGN lines using chess.js/Stockfish where possible. Use the existing generated JS pathway first; do not add costly vector embeddings without a measured need.
- [ ] RAG changes retrieve trusted contextual evidence; they do NOT fine-tune neural model weights. **NO user-facing PDF upload button.** Students import PGN, FEN and approved public games only.
- [ ] Prove citations resolve to exact licensed source/page, and unsafe/unreviewed material cannot be published.

### Phase 4 — Chess.com, Lichess, Cedar game imports and online research
- [ ] Test the existing buttons and server/cedar/coach-games.js using real PUBLIC completed games, rate limit API access, handle pagination, usernames, no games, private/unavailable profiles, network timeouts, duplicates and PGN export. Respect each platform's current API/usage requirements.
- [ ] Confirm completed Cedar Play games auto-save once and can be reviewed in Coach Arena without user upload; preserve identical PGN and account ownership. Stop unauthorized other-account imports.
- [ ] Vertex grounded search is optional and initially OFF. Implement only after explicit quota, provider ID and server credentials are verified. When asked for new chess news/video advice, do a bounded search, return a real citation, retrieval timestamp and fact-versus-engine distinction. Don't claim a web hit was analyzed with Stockfish unless it truly was.
- [ ] Verify server/cedar/coach-videos.js YouTube metadata search and external links. YouTube thumbnails/titles/descriptions are NOT proof Cedar watched the videos. Cache publicly available metadata and show limits clearly.

### Phase 5 — actual live female voice, not browser "Live Talk" only
- [ ] Read **docs/CEDAR_GCP_VOICE_EXECUTION.md** in full.
- [ ] Create deploy/cedar-voice with version-pinned Dockerfile, authenticated /health and /synthesize endpoints, max input size, concurrent-request guard, cancellation and usage metrics; keep private, never ship a publicly exposed GPU endpoint.
- [ ] Download/test **ResembleAI/chatterbox-turbo**, using an authorized female reference sample and recording licensing/maintenance risk; optional Kokoro-82M benchmark; browser voice remains default Lite fallback.
- [ ] Integrate trusted metered speech-to-text (browser default; optional Groq whisper-large-v3-turbo) plus short conversational turns, interruption and clear end/restart lifecycle. Test microphone permission denial, no echo feedback, early cancellation, network loss and service scale-to-zero cold start.
- [ ] Add AI tier and wallet gate before requesting audio, actual seconds settlement and refund. Provide p50/p95 TTS start, transcript accuracy and GPU costs. If GPU cost exceeds the target, leave voice enhancement disabled and report it honestly.
- [ ] Do not launch a GPU without authorized GCP credentials, Cloud Billing controls and a bounded paid staging approval.

### Phase 6 — Bachs and manual bank transfer verification
- [ ] Read api/coach-payments.js, api/coach-bachs-webhook.js, api/coach-admin-payments.js and docs/CEDAR_SITE_ADMIN_SETUP.md.
- [ ] For Bachs sandbox verify endpoint schema, checkout response parsing, signed **raw-body** webhook v1/v2, timestamp, duplicate/replayed or out-of-order event IDs, provider amount/currency, payment user/product, atomic fulfilment and refunds/failed/cancelled statuses. Verify real sandbox URL, not a browser redirect.
- [ ] Manual transfer is only available if owner entered verified bank name, payee and ten-digit account and set it enabled, AND COACH_MANUAL_PAYMENTS_ENABLED=1. Admin **Approve**/**Reject** requires authenticated owner and actual bank-record verification; users cannot self-credit.
- [ ] Test two distinct users: one can inspect only their own payments, gift credits and support; staff roles can't escalate. Expired gift/spend race must refund correctly. No new approved purchases until sandbox confirms financial consistency.
- [ ] Document Bachs settlement timing/fees and manual bank reconciliation process. Do not invent merchant bank details, secrets or prices.

### Phase 7 — release and UX QA
- [ ] Test 360, 390, 430, 768, 1280px viewport widths. Browser screenshot checks of public Home, Login, Signup, signed-in Play, games, every Hub tab, Coach Arena drawers, Help, Support, Admin and staff denial state. Verify white/green/blue type is readable; icons and chess pieces persist; no horizontal scroll overflows.
- [ ] Verify keyboard/tab focus, aria labels, support and suspended appeal access, microphone permission denial, opt-in memory deletion, data exports and user session sign-out; protect admin routes on the SERVER, not just hidden buttons.
- [ ] Re-run npm run build and the minimal targeted new tests. Do not run GPU load tests without spending approval.
- [ ] Return exact changed files, proof of tests, new GCP resources and billed usage (if any), provider/API blockers, model cache hit rates, estimated monthly cost, and **GO / NO-GO**. PR #17 remains draft and unmerged until owner authorizes release.

## 7. Avoid these costly/redundant mistakes

- Do not rebuild the entire UI or change chess-piece colours and SVGs.
- Do not run continuous paid GPU, enable min-instances=1, build a full 20B LLM on Cloud Run, or activate all premium models by default.
- Do not assume Cloud Run billing budget email alerts stop spending.
- Do not use a separate Cloud SQL instance for tables already secured in Supabase unless measurements justify migration and owner approves it.
- Do not create a PDF import page for students or copy copyrighted chess books without rights.
- Do not store or log secrets; do not fetch users' private Chess.com/Lichess games without authorization.
- Do not enable ads/reward credits without provider validation and a durable anti-replay reward ledger.
- Do not fabricate performance, Elo, latency, cloud bill, active bank or API state.
- Do not change plan allowances, issue fake credits, assign an owner role or enable payment flags without explicit owner approval.

## 8. Actual owner-only blockers (Codex must not guess these)

1. **Supabase first Cedar owner**: actual coach_admin_roles currently contains zero staff. Someone with trusted Supabase SQL privileges must insert the verified auth.users UUID for owner; Codex must never guess a UUID from the account name.
2. **Google Cloud identity**: GCP project ID, authenticated account/workload identity, billing plan/quota and permission for paid GPU sandbox need verification by the owner. A valid browser console login is not transferable to the Codex Web container.
3. **Voice rights and budget**: a legally authorized voice reference or licensed preset, accepted neural TTS costs and a capped staging test budget.
4. **Chess-theory legal sources**: only the owner/licensor can confirm redistributable/usable material; do not source arbitrary copyrighted PDFs.
5. **Bachs and bank**: sandbox secrets, verified merchant identity and bank recipient and final prices, separate from launching live merchant payments.
6. **Legal policies**: real Terms, Privacy, cancellation/refund language for paid launch.

**If a blocker exists:** finish non-billable code/tests, document what remains with precise steps, and report NO-GO. Do not ask for all secrets in chat, turn anything on, or force an expensive deployment.

## 9. Output contract — deliver evidence, not vague "done"

Return a compact report with:
- Start and end commits, PR URL, no merge.
- Code/files changed and why, broken down by phases 0–7.
- What was ALREADY there, what Codex implemented, what is intentionally OFF.
- Tests: test command, exact result, plus screenshots/latencies where available.
- Model selection: actual provider/model IDs, which TTS artifact downloaded and its checksum/revision, if any, and where it lives.
- GCP: authenticated project ID/project number, region, services, cost impact and whether GPU was deployed or blocked.
- Budget: USD worst-case/typical cost estimates at 10/50/200/300 users, cache hit rates and why $30/month remains protected (or isn't).
- Bachs sandbox verification and two-user payment/account isolation results.
- Remaining owner actions and explicit **GO / NO-GO**; no fabricated success.

## 10. Reference links

- GCP/voice exact execution: docs/CEDAR_GCP_VOICE_EXECUTION.md
- Admin/bank/roles: docs/CEDAR_SITE_ADMIN_SETUP.md
- Theory prep: docs/COACH_ARENA_THEORY_PIPELINE.md
- User pages/design: docs/CEDAR_DESIGN_SYSTEM.md
- Remaining release work: docs/CEDAR_REMAINING_RELEASE_CHECKLIST.md
- Supabase previous state: docs/COACH_ARENA_SUPABASE_STATUS.md (historic: later migrations and code have advanced beyond it).
- Official payment provider: https://docs.bachs.io/guides/checkout/checkout-sessions and https://docs.bachs.io/guides/webhooks/overview
- Google Cloud: https://docs.cloud.google.com/run/docs/configuring/services/gpu and https://cloud.google.com/run/pricing
