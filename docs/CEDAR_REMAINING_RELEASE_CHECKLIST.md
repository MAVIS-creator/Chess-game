# Cedar Chess — verified remaining work before public release

**Checked:** Coach Arena draft PR #17, November 30, 2026. Status is not a statement that features are launched or that mobile/payment transactions have been tested.

## Shipped in code or database, still requiring end-to-end tests
- Normal Cedar Chess / Play, existing 3D/2D chessboard, game analysis and completed Cedar vs AI PGN archive.
- Coach Arena compact UI, legal moves, FEN/PGN import, initial Chess.com and Lichess completed-game API import, basic Stockfish + original-theory retrieval.
- Supabase cloud chat adapter, existing on-device fallback, transcript and board-position archive.
- Site-wide Owner/Moderator/Support admin UI with role-checked API endpoints, account scope suspensions, audit logs, support tickets.
- Supabase Lite/Advanced/Master plan configurations, model allowlists, atomic AI-credit reservations and refund paths. **Advanced/Master disabled for sale**.
- Verified owner-only manual review transaction and student payment-status history.
- Owner-managed receiving bank details in Supabase plus on-screen bank name/account holder/10-digit account and Copy Account Number when enabled. **No real account configured.**
- Bachs sandbox checkout and webhook handler, but no completed provider integration test or production activation.
- Optional YouTube video search endpoint, but no verified live search credentials or video content comprehension.

## Must finish before taking customer money
1. Assign the intended real owner account UUID as a Cedar admin through Supabase Auth and trusted SQL. No owner currently seeded.
2. Configure server-only Supabase service credentials and test ordinary-user denial, owner/moderator/support visibility, and suspended-user appeal access on both mobile and desktop.
3. Enter the real bank recipient through the owner panel and manually confirm account ownership, choose products and prices, and test manual transfer approval/rejection plus exact-once wallet delivery. Keep \`COACH_MANUAL_PAYMENTS_ENABLED=0\` until successful.
4. Validate Bachs sandbox checkout **and** signed webhook idempotency before enabling live. Support cancellation, failure, refund/reversal, and stale pending status.
5. Benchmark model inference charges, GPU voice use, and global spend ceilings. Request caps alone do not guarantee a hard $30 cloud spending ceiling.
6. Run concurrency/failure tests: double payment submissions, failed AI calls, two-user RLS separation, expiring gifted credits, voice consumption and account suspension during an in-flight request.
7. Test browser speech permissions, background/interrupt handling, phone layout, real Chess.com/Lichess imports, and Cloud/Play restoration with the latest Vercel preview.

## Product experiences not finished
- True expressive neural **female real-time voice** (current browser Live Talk is turn-taking preview, not full-duplex speech).
- Grounded Vertex AI/web research fused into trustworthy coaching answers, credible verified YouTube video recommendations; current video feature is metadata search only.
- Licensed chess books/PGNs ingestion into the RAG index with per-page metadata, legal approval, chess notation verification and accuracy testing.
- Opt-in persistent personalized chess-learning memories and privacy controls; the coach_memories schema exists but full memory extraction/consent is not wired.
- Enforced billing of all voice seconds, streaming concurrency and plan-specific model routes; the voice allowance UI alone does not constitute enforcement.
- Rewarded ad integration and verified ad-credit grants; do not assume ads pay for expensive AI calls.
- Central student **Billing & Credits** hub (today most payments are inside the Coach Arena drawer), full billing receipts/dispute/refund workflow.
- Player **Progress & Training** page with learning goals, mistake patterns and spaced-review tasks.
- Clear **Privacy & Data Controls** page for session deletion, consent and export, plus up-to-date Terms/Pricing/Cancellation disclosures.
- Notifications for approved/rejected payments, support responses and expiring passes.
- Admin staff role-management and bank verification handoff beyond trusted SQL bootstrap; no public self-registration for admin.

## Codex-minimizing handoff
Aim to leave Codex only provider-dependent model/voice deployment, approved theory corpus ingestion, Lichess/Chess.com live tests, Vertex/YouTube grounding quality, and Bachs sandbox end-to-end tests. Continue to validate present work rather than rebuilding existing pages.

**Safety:** no live money, model billable inference, or automatic ad reward crediting was enabled by this checklist.
