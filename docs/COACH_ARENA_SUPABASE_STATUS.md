# Coach Arena — Supabase backend implementation (29 November 2026)

Connected Supabase account's **Chess-game** project: `krhayreuszwbnmumwdozh` **is NOT the correct ID**. The verified Cedar Supabase project is `krhayreuszwjdvwwwbmf` (eu-west-1, ACTIVE_HEALTHY).

## Migrations applied and verified directly in Supabase
- `create_cedar_coach_completed_game_archive` — existing auto-saved finished Cedar game PGNs; RLS owners only.
- `create_coach_arena_user_memory_plans_credit_and_knowledge_tables` — ten domain tables below.
- `restrict_coach_messages_to_student_authored_client_inserts` — browsers cannot impersonate coach messages.

| Table | Purpose | Client grants |
|---|---|---|
| coach_profiles | Chess level, teaching style, chosen voice, explicit learning-memory opt-in | Own CRUD |
| coach_conversations | User's saved chess chat sessions | Own CRUD |
| coach_messages | Chat messages | Own read/delete and **student-role** insert only |
| coach_memories | Opt-in editable strengths, weaknesses, preferences | Own CRUD |
| coach_plans | Lite, Advanced, Master; pricing and usage configuration | Read only |
| coach_wallets | Available and reserved credit balances | Own read only |
| coach_credit_ledger | Immutable credit and reward events, unique idempotency keys | Own read only |
| coach_payments | Bachs or manual payment evidence and review status | Own read only |
| coach_games | PGN of imported external or study games | Own insert/read/delete |
| coach_knowledge | Reviewed chess-theory passages, page/source/license metadata | Published rights-approved read only |

**Security:** RLS is enabled on all ten tables. There are no direct client INSERT/UPDATE privileges for wallet, ledger, payments, plans or knowledge. Client-side checkout success is never authorization to add credits. A future private backend service must verify provider webhooks or admin review and then atomically grant entitlements, record payment and settle ledger usage.

**Plan activation state:** Lite read-only plan row is present, but chat/token quotas, purchases and subscription enforcement are NOT wired. Advanced and Master rows are disabled and have no sale price. Do not sell them before a durable credit transaction implementation and billing tests.

**Existing Cedar data:** `cedar_match_history`, `cedar_ai_profiles`, `cedar_shared_openings` were preserved. They should not be recreated.

**New finished-game archive:** `cedar_coach_game_archive` stores completed on-site games to support automatic Coach Arena imports. `coach_games` can later hold external Chess.com/Lichess games or personal PGN copies. The two tables intentionally serve different purposes for now, but can be consolidated after a data migration.

**Not yet connected end-to-end:** Cloud chat sync (currently browser-local), opt-in learning memory, paid credit deduction, Bachs webhook verification, ad rewards, persistent tier entitlements, full PDF knowledge corpus. API keys must remain server-only.

**Suggested narrow Codex work:** Run end-to-end tests of existing Coach Arena PR #17, hook the existing UI saved chat adapter to the above tables, verify finished-game auto archive, finish provider voice/LLM and payments backend. Do not rebuild the schema or rebrand Cedar Chess.
