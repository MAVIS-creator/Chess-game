# Cedar implementation and release evidence — 30 November 2026

**Release decision: NO-GO for paid activation, merge or production deployment.**
The implementation is delivered on `feature/cedar-coach-classroom`, existing draft
[PR17](https://github.com/MAVIS-creator/Chess-game/pull/17). Starting commit:
`11020c422ec39e55d08f33f9ab665d8c08101ba1`. Final delivery SHA is recorded in the
PR delivery summary. No hosted database migration, production deployment,
new cloud resource, model-weight download or paid inference was performed.

## Implemented versus existing

| Phase | Existing capability preserved | Added and verified this cycle |
|---|---|---|
| 0 | Existing project, auth, signed staff roles, Stockfish19 service, game, Hub and Support | Read all requested guides plus Admin/theory/design guides; clean install/build; CLI identity/project/service/permission verification; read-only live schema/model/plan audit |
| 1 | Atomic Cedar credit grants/debits/refunds and existing request limits | Additive private micro-USD ledger with serialized reservations, idempotency, daily/monthly/provider caps, per-user/global concurrency, rate expiry, kill switch, settlement and conservative unknown-cost holds. Exact model allowlist. New policy defaults OFF; no rates seeded or live settings overwritten |
| 2 | Legal chess.js board, Stockfish/browser fallback, archive and private cloud chats | Full-FEN/settings/build-keyed engine cache and request coalescing; legal PV truncation; opt-in user-confirmed learning notes, private contextual recall and existing delete/export controls. No automatic neural training or shared private dialogue cache |
| 3 | Original Cedar theory notes and developer PDF pathway | Hash-bound PDF review, approved pages, normalized passage deduplication/review queue, required license/page/source metadata, runtime exclusion of unreviewed rows, revision-keyed retrieval cache. No external books or user PDF uploads |
| 4 | Chess.com/Lichess imports and one-shot Cedar archive reuse | Bounded progressive PGN sample review (up to12 legal unique full-FEN positions, one sequential worker, two global batches/one per-user, two daily admissions/user,20s deadline). Cancellation; legal completed-game validation; public video cache and gated Vertex Google Search source metadata. Real public imports tested; paid research not called |
| 5 | Lite browser SpeechRecognition/SpeechSynthesis | Interrupt/stop/stale-turn protection, no speaker echo, microphone-denial handling. Private Chatterbox service, sentence WAV stream, actual audio/runtime diagnostics, reference consent/hash gate, model artifact hashes, non-root pinned image, concurrency1 and120s watchdog. Google IAM/WIF ID-token bridge; metered gateway and tier gating. Real TTS benchmark BLOCKED |
| 6 | Owner-only manual bank approval/rejection and credit gifts | Raw-body Bachs v1/v2 verification, merchant/environment binding, atomic event/fulfilment RPC, replay/conflict rejection, late-failure protection and refund review queue. Official sandbox key/API/checkout contracts checked; two-user local SQL/API fixtures tested. Real sandbox BLOCKED |
| 7 | White/green/blue theme, typography, original white/black pieces and game |75 Chromium page/width cases including Play, public pages, Coach, every Hub tab, Support and staff denial; keyboard focus and mocked mic denial. Existing chess and contrast tests retained |

## GCP verification — read only

Official Google Cloud SDK591.0.0 was already installed under
`/workspace/tools/google-cloud-sdk`; initial bare preflight missed PATH. After
adding that existing SDK to PATH, `bash scripts/cedar-gcp-preflight.sh` succeeded.
No duplicate CLI install or browser-account assumption was used.

- CLI principal: `akintunde.dolapo1@gmail.com`.
- Verified project: `joint-inspection-510310`, number `567370443508`.
- Existing `chatgpt-stockfish`, `us-central1`, revision `chatgpt-stockfish-00009-njl`.
- URL: `https://chatgpt-stockfish-7d5y5wcyta-uc.a.run.app`; documented numeric URL
  is the same project/service. Resources:2CPU/2GiB, min0/max10, unchanged.
- Read-only permission probe confirmed project-get, Cloud Run get/list/update,
  Artifact Registry get and Vertex prediction permission. **Permission is not a
  spending authorization.** No permission was granted and no service changed.
- No Cedar voice service was present in the inspected region. GPU quota, credits,
  all-in billing and a paid staging envelope remain unverified.
- CLI credentials do not configure Vercel. Its private voice bridge still needs
  owner-approved ADC/WIF and an allowlisted service-account invoker with narrow
  OpenID-token impersonation permission. No private key fallback was added.

## Exact models and artifacts

| Use | Provider / model | State |
|---|---|---|
| Chess | Existing GCP + browser Stockfish19, npm stockfish19.0.1 | Preserved; local CPU benchmark only; no new remote analysis job |
| Lite text | Groq `openai/gpt-oss-20b`, key `cedar-lite` | Preserved; provider fixture tests, no paid request |
| Advanced | Gemini `gemini-2.5-flash`; OpenRouter `openai/gpt-4.1-mini` | Remain disabled |
| Master | OpenRouter `openai/gpt-4.1` | Remains disabled |
| Expressive voice | `ResembleAI/chatterbox-turbo`350M | Service/streaming/benchmark harness prepared, no weight download/inference |
| Lighter voice candidate | `hexgrad/Kokoro-82M` | Metadata-only candidate; no silent substitution |
| Optional STT | Groq `whisper-large-v3-turbo` | Not activated or benchmarked; browser recognition remains implemented default |

Chatterbox HF revision: `749d1c1a46eb10492095d68fbcf55691ccf137cd` (publisher MIT).
Code: `ab55923c27757c90cfcc407baa57dc25a7d25217`; Perth:
`ff1c8ac55a976971245cdd53c18d6131ca00d993`; actual upstream license text retained.
Kokoro metadata: `f3ff3571791e39611d31c381e3a41a3af07b4987` (publisher Apache2.0).
No local weight checksum exists because no weights were downloaded.

Official PyTorch2.6/CUDA12.4 base manifest pinned:
`sha256:77f17f843507062875ce8be2a6f76aa6aa3df7f9ef1e31d9d7432f4b0f563dee`.
Only registry metadata was read; image layers were not pulled. Python3.11 dependency
resolution succeeded into `deploy/cedar-voice/requirements.lock`; actual container
installation/CUDA runtime, voice quality and watermark behavior remain unvalidated.
Upstream explicitly declares Chatterbox retired research since August2026. Model
license does not grant rights to an arbitrary female reference clip.

## Tests and measured evidence

- Initial `npm ci` and `npm run build` succeeded before edits.
- Read-only hosted ACL checks confirm reserve/settle/fulfil/manual-review/bank functions are executable by service_role, not anon or authenticated players.
- Final build runs chess rules, contrast,11 Node coach tests, voice lifecycle,
  TypeScript and Vite. CPU Python tests:3 (private voice transport and synthetic
  PDF rights/hash/page gates). All pass locally; final GitHub status must be
  checked against delivery HEAD.
- PostgreSQL tests use PGlite and a read-only schema/function snapshot of existing
  tables, not a substitute invented credit ledger. Actual existing reservation,
  settlement and fulfilment functions run with the new migration. Concurrent
  promise calls test admission/idempotency; this is not a distributed load test.
- Real API handlers and supabase-js REST transport are tested against those local
  fixtures. Auth/provider/payment responses are explicit fixtures. They prove
  software contracts, **not** a real Bachs sandbox settlement or Groq quality score.
- Authenticated voice HTTP transport is tested with synthetic WAV fixtures; no
  claim of Chatterbox laughter, gender quality, STT accuracy, VRAM or neural latency.
- Local Stockfish benchmark: approximately250–260ms for two250ms search samples;
  both returned legal moves. See [record](cedar-verification/stockfish-and-public-imports.json).
- Real public imports:8 completed games each from Chess.com(`erik`) and Lichess
  (`thibault`), all legal replays; approximately1.32s and0.82s. Initial Node requests
  needed this environment's configured proxy/system CAs; TLS verification was
  preserved. No platform OAuth/private-history claim.
-75 local Chromium cases at360/390/430/768/1280px, no horizontal overflow or browser
  exceptions. Fixture auth/account data, no real production sign-in. Play used
  actual rendering/game entry with software graphics, waited for full HUD/board initialization and verified32 initial pieces. Keyboard focus and mocked
  microphone denial verified. Not a real iPhone/Safari/audio-hardware certificate.
  [Summary](cedar-verification/browser-summary.json), [Coach phone](cedar-verification/coach-390.png),
  [Play phone](cedar-verification/play-390.png).
- Cache tests: duplicate concurrent public evidence requests invoke one loader;
  a repeated request hits cache, expired entries reload and invalid exact-tablebase
  entries are rejected. Metrics are instrumented per worker. No live hit ratio or
  monetary cache savings is claimed from fixture tests.
- Production npm audit:0 vulnerabilities. Existing large Vite chunk warning remains;
  no chess-piece assets were replaced. CI/bridge target Node22; local runtime Node24.

## Budget: target approximately USD30/month, not an all-in billing guarantee

New policy is OFF and unapplied. Proposed serialized policy:USD30 monthly ceiling,
USD5 emergency allowance withheld,USD1/day andUSD15/provider/month, max4 active
paid operations and max1/user; enhanced synthesis additionally max1 globally.
Provider rates must be reviewed/enabled, fresh and identity-matched. Unknown
charges retain their reservation; successful measured usage releases the unused
amount. Failed/cancelled synthesis does not charge a user's daily voice allowance,
but may retain a financial hold. Crashed reservations require reconciliation,
not automatic refund/retry. Old uncertain holds carry into later months until
resolved. These controls do not cap unrelated cloud resources or provider accounts.

Published Groq20B rates checked:USD0.075/M input,USD0.30/M output. No cache discount
assumed. Illustrative Lite workload:8 messages/day for30 days,2000 typical or16000
reserved-envelope input tokens,240 output. **Not measured user demand or invoices.**

| Active Lite users | Uncapped monthly calls | Typical USD | Envelope USD |
|---:|---:|---:|---:|
|10|2400|0.5328|3.0528|
|50|12000|2.6640|15.2640|
|200|48000|10.6560|61.0560|
|300|72000|15.9840|91.5840|

The existing750/month global request limit would instead permit at most750 calls
across everyone:USD0.1665–0.954 at those assumptions. Daily50 also applies; account
allowances are not a guarantee of global availability. Dollar enforcement is
separate. [Reproducible projection](cedar-verification/cost-projection.json).

Existing tiers stay8/2/0sec/10 credits(Lite),50/10/1800sec/110(Advanced disabled),
100/25/5400sec/360(Master disabled). Proposed marketing20/150/400 messages,
2/15/50 reviews and10/60/180 voice minutes are **not adopted**.

Illustrative L4+4CPU+16Gi active rate from the guide is~USD1.05/hour. Assuming
one GPU minute per speech minute *only for illustration*, a single Advanced
user consuming30min/day costs~USD15.70/month in active compute, Master90min/day
~USD47.09, before cold starts, idle tail, other AI and infrastructure. Actual
real-time factor is unmeasured. Full neural allowances cannot be promised within
USD30 at scale. Keep browser voice default; obtain real staging measurements
before offering enhanced voice. Existing Stockfish/Vercel/Supabase/egress/storage,
fees and taxes are not yet reconciled to invoices. No always-on GPU is authorized.

## Remaining gates / exact next action

1. Review the additive `20261129235827_cedar_coach_cost_voice_controls.sql` against
   hosted schema. It is deliberately **not applied**. No plan/model/owner/bank rows
   were overwritten. Do not blindly replay all historic migrations.
2. Trusted Supabase operator assigns the real owner Auth UUID; staff count remains0.
   No synthetic fixture identities were inserted into hosted Supabase.
3. Supply server credentials through secret configuration, not chat/PR. This Codex
   process has no Groq/Gemini/OpenRouter/YouTube/Bachs keys, service-role key,
   MCP token or ADC file. This is not proof those are absent from Vercel.
4. Approve a small separate paid voice stage, real authorized female-reference
   clip/hash/permission record, private IAM/WIF invoker and measured cost envelope.
   Then stage the pinned weights **on GCP**, build privately and run the bounded
   benchmark through the metered gateway. Do not deploy this draft to production.
5. Review current provider and Google Search per-query pricing, seed fresh disabled
   rate snapshots and independently approve activation. No billable inference or
   budget-policy enablement was performed here.
6. Real Bachs sandbox merchant ID/keys/webhook and two-account tests remain required.
   Separate webhook gate permits reconciling prior payments while checkout is
   paused. Official sandbox API can return `checkout.bachs.io`; URL host alone
   does not identify the environment. Refunds, partial refunds and spent-credit
   reversals need company policy and independent owner reconciliation; queue only,
   no invented automatic debit. No real bank recipient or price was entered.
7. Add genuinely licensed external theory PDFs only after source/page rights and
   chess review. Original notes already work. Optional enhanced Groq STT, approved
   public fixed-phrase audio caching and real hardware/full-duplex voice validation
   remain future work, not claimed completed features.
8. Review legal/payment policies, actual all-in bills, mobile hardware QA and live
   provider behavior. PR17 stays draft. **Owner authorization is still required
   before any merge or production deployment.**
