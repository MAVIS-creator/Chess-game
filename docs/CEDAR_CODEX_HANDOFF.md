# Cedar Chess — Minimal Codex handoff

Last verified: 2026-11-30.
**Base:** draft PR #17, \`feature/cedar-coach-classroom\`.
**Goal:** finish provider-level Coach Arena features and release verification using minimal coding-agent time. **DO NOT recreate the website, Account Hub, admin, banking, model tiers or Supabase schema.**

## Completed in the PR
- Separate public Home, Login and Signup; signed-in Play match setup and standard top nav.
- Existing Cedar Chess game, mobile 2D/desktop 3D, original black and white SVG chess pieces; game archive.
- Optional Coach Arena, FEN/PGN review, import buttons for Chess.com/Lichess, transcript save/replay and built-in browser speech preview.
- Site-wide role-gated Owner/Moderator/Support Admin and customer support/appeals; RLS protection and database mutation functions.
- Account Hub: Billing & Credits, Progress & Training, Game Library, Privacy & Data, real server-created Notifications, Rewards (ads disabled until approved), FAQ/policies.
- Owner-configured bank recipient (bank name, account holder, ten-digit account number) in Supabase; copyable details on checkout only when manually enabled.
- White/emerald-green/blue design tokens and mobile CSS across site. Original pieces and chessboard game rules unchanged.
- \`npm run build\` runs chess regression tests, the fast \`test:contrast\` palette check, TypeScript and Vite build.

## Codex permitted work, in priority order
1. **True conversational model:** connect and benchmark approved hosted model to Coach Arena's existing AI request pipeline. Respect plan-based model selection, atomic AI-credit reservations, rate/voice caps, provider spending protections, and exact response audit. No invented quality %.
2. **Live female voice:** implement a clear opt-in, interruption-safe real-time conversation session (not a sequence of click-to-speak browser voice previews); report practical voice costs, interruption accuracy, and fallback. Do not enable unlimited free neural speech.
3. **Chess RAG quality:** ingest only owner-approved licensed/public-domain chess theory sources into existing \`coach_knowledge\` pipeline, with source/title/location references, deduplication, chess.js move legality checks and Stockfish verification when appropriate. **No user-facing PDF import page.**
4. **Online enrichment:** verify Chess.com/Lichess imports using real public games; use Vertex-grounded search and approved YouTube metadata discovery, cited and labelled. No false claims that Cedar watched videos or independently evaluated their tactical quality.
5. **Payments and spend gates:** verify Bachs provider sandbox signed webhook, replay idempotency, incorrect amount/currency, cancellation/refund and disabled-flag behavior. Manual owner approval uses existing DB RPC; do not rewrite or accept browser-controlled confirmation.
6. **QA/release:** run browser checks at 360/390/430/768/1280px; test Home, Signup/Login, standard Play HUD, Coach Arena drawers, all Hub tabs, support, role-denied Admin, staff roles, bank transfer and notification updates. Fix only reproducible failures.

## Hard restrictions / safety
- Keep **normal Cedar Play** the primary free experience, and Coach Arena optional.
- No public "admin signup"; owner is bootstrapped through trusted Supabase SQL using verified Auth UUID. Ordinary users never get privileged service-role keys or admin writes.
- Do not fabricate bank name/account number, price, ad rewards, subscription renewals, performance ratings, usage metrics or AI benchmark results.
- No live paid provider or manual bank checkout activation until the owner gives real bank information, bank ownership is verified, the first owner role is configured, a two-account payment test passes, and spending budget is enforced.
- Do not run large CI permutations or waste minutes redoing already-green tests. \`npm run build\` is the fast baseline.
- Preserve actual chess pieces, game logic, colour contrast and Account Hub design. White + green + blue, dark readable text; AA contrast >=4.5:1 for normal text. Review \`docs/CEDAR_DESIGN_SYSTEM.md\`.
- Do not merge or deploy to production unless owner explicitly authorizes it after receiving the readiness report.

## Owner tasks (do not ask Codex to guess)
- Assign the correct real Supabase Auth UUID as first \`owner\` in trusted SQL.
- Supply legitimate receiving bank name, account holder and number through the owner portal, then verify account ownership.
- Supply/approve live provider credentials, model/provider choices, payment prices and policy terms.
- Obtain rights to source chess theory PDFs/PGNs to index; agree to the proposed voice/provider operating budget.
- Decide whether optional rewarded ad network is worth implementing and obtain an approved provider.

## Completion report format
Return (1) exact branch/commit and PR, (2) implemented vs blocked features, (3) test outcomes with direct evidence, (4) spending impact, (5) credentials/operator actions required, (6) **GO / NO-GO** for merging. Never claim end-to-end verification from TypeScript build alone.
