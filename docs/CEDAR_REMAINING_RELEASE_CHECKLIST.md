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

## Cedar account pages and professional UI — implemented in PR #17
- Responsive, navigable **Account Hub** at `/?mode=hub` with 8 sections: Overview, Billing & Credits, Progress & Training, Game Library, Notifications, Rewards, Privacy & Data, Help & Policies.
- New **white, emerald-green and blue** professional page styling across sign-in, account recovery, public Play menu, Coach Arena, support desk, and role-gated Admin. Normal Play board artwork and chess pieces were kept intact.
- Billing shows verified bank name, account holder, copyable 10-digit number (only when enabled), live plan/usage/balance, plan validity, payment approval status and credit ledger. Disabled until products/bank settings are configured.
- Progress uses actual saved Cedar AI game results, score percentage (NOT Elo), difficulty breakdown, recent match history and player-created practice goals with sessions, pause/resume/delete.
- Game Library lists recent owned Cedar and imported PGNs with exports and direct hand-off to Coach Arena for review.
- Privacy choices are opt-in and saved on Supabase. Data export is bounded; users can delete their owned cloud coach chats, memories, game imports, archives and personal goals. Full legal data requests and entire account deletion still go to support.
- Notifications are server-issued via database triggers for bank payment approval/rejection, support replies and gifted plans/credits. No browser can fabricate notification rows.
- Rewarded-ad UX is deliberately disabled pending approved provider verification; bonus gifts and audit-ledger history appear only when real.
- Admin supports owner-only **Staff access** page, allowing role-grant/revocation for existing Cedar Auth accounts (support/moderator), and keeps the first owner bootstrap in the trusted Supabase SQL editor. No public "admin signup" loophole.
- The new account tables use owner-only RLS and restrictive site-ban policies. Every account API still re-verifies JWT and site access.

## Product experiences not finished
- True expressive neural **female real-time voice** (current browser Live Talk is turn-taking preview, not full-duplex speech).
- Grounded Vertex AI/web research fused into trustworthy coaching answers, credible verified YouTube video recommendations; current video feature is metadata search only.
- Licensed chess books/PGNs ingestion into the RAG index with per-page metadata, legal approval, chess notation verification and accuracy testing.
- Automatic extraction, summarization and updating of personalized chess-learning memories is not wired end to end. The opt-in preference and manual privacy controls are now implemented.
- Enforced billing of all voice seconds, streaming concurrency and plan-specific model routes; the voice allowance UI alone does not constitute enforcement.
- Rewarded ad integration and verified ad-credit grants; do not assume ads pay for expensive AI calls.
- Downloadable tax-compliant payment receipts and a full payment dispute/refund and chargeback workflow require provider and operator verification; the central Billing & Credits page is now built.
- Automated mistake detection, spaced repetition, and AI-generated study schedules are still pending; the real-match Progress & Training page and editable goals are built.
- Operator-reviewed final Terms of Service, Privacy Policy, refund/cancellation and pricing disclosures are still needed before selling; functional Privacy & Data controls and a provisional Help & Policies page are built.
- Scheduled alerts for upcoming plan expiry, opt-in training reminders, push/email delivery and notification pagination remain unimplemented; in-account server-generated payment/support/gift notices now work.
- Email invitations/SSO and operational staff security onboarding (MFA) require account-level configuration. Owner-only staff role granting/revocation is implemented; the first owner is intentionally bootstrapped through trusted SQL.

## Codex-minimizing handoff
Aim to leave Codex only provider-dependent model/voice deployment, approved theory corpus ingestion, Lichess/Chess.com live tests, Vertex/YouTube grounding quality, and Bachs sandbox end-to-end tests. Continue to validate present work rather than rebuilding existing pages.

**Safety:** no live money, model billable inference, or automatic ad reward crediting was enabled by this checklist.
