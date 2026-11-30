# Cedar Chess delivery

## Phase 9

The latest implementation commit `1382e76` passed CI and has a Ready 10-function preview. Both pinned models were retained and verified in private storage. Kokoro is running on private Cloud Run staging and produced four hosted WAVs. Chatterbox produced three offline CPU WAVs. The observed Kokoro cold path and Chatterbox CPU inference latency leave premium voice gated.

Production release remains gated on ownership, database backup and migration, signed-in gateway and provider/payment validation, the scanner check, and commercial hosting compliance. PR 17 stays draft.

[Phase 9 evidence and rollback](docs/CEDAR_PHASE9_VERIFICATION.md) · [Chess PDF intake](docs/COACH_ARENA_THEORY_PIPELINE.md)

## Phase 8 checkpoint

Phase 8 continues the implementation in [draft PR 17](https://github.com/MAVIS-creator/Chess-game/pull/17) on `feature/cedar-coach-classroom`. The verified starting HEAD was `b5bdd0b44bafb3cba2a2a2b8299904305ee2e9e7`. The previous CI checkpoint was run `46330568053`. The prior implementation report remains the record of that checkpoint. This file was added because the named final delivery file was absent at the starting HEAD.

**Release status is gated.** The serverless limit is repaired. Vercel reported a successful branch preview. The preview passed 23 authenticated HTTP smoke checks. Hosted migration, verified owner access, provider and payment tests remain release gates. Commercial checkout and public Advanced and Master activation remain disabled.

| Status | Phase 8 evidence |
|---|---|
| IMPLEMENTED | Reused the existing handlers and consolidated compatible routes into one Vercel dynamic entry point. The separate payment webhook, administrative routes and long-running functions retain their handlers and timeouts. |
| VERIFIED WITH FIXTURES | Node 22 `vercel build` generated 10 function directories versus 19 at the starting commit. All 17 API paths have method and authentication regression coverage. Existing payment, spending, voice, chess and database fixtures passed. Chromium passed 75 fixture scenarios. |
| VERIFIED LIVE | The protected Vercel preview passed the live browser entry-point and API HTTP checks. GCP CLI authenticated and confirmed the expected project, billing linkage and existing Cloud Run services. Hosted Supabase schema metadata was read. Kokoro produced six real local CPU audio samples using the pinned model and a publisher-provided voice. The approved pinned artifacts were downloaded, checksummed and staged in private short-lived GCP storage. |
| PREPARED | Private scale-to-zero Chatterbox deployment design and a phase-wide reservation ledger. |
| BLOCKED | Full signed-in preview flows lack a verified Cedar owner account and preview-only backend credentials. No verified Mavis Supabase Auth UUID matched the linked GitHub account. Hosted backup and isolated staging evidence are required for migration. The bounded Chatterbox CPU builds both failed before inference. The authorized retry reached an unsupported Docker file-mode instruction, corrected in the reproduction bundle. GPU quota, hosted API credentials and Bachs sandbox access are tracked in the infrastructure report. |
| NOT STARTED | Production rollout and commercial checkout activation. |

[Infrastructure verification, benchmark and rollback details](docs/CEDAR_PHASE8_INFRASTRUCTURE_VERIFICATION.md)

## Cedar theory seed and branded Auth email

Cedar's existing Coach endpoint now retrieves the 177 owner-approved original coaching records using the bundled lexical index. Existing notes remain eligible, IDs and passage hashes are preserved, and the classroom can request an authenticated theory lookup when the conversational provider is unavailable. The private review archive is excluded. No embeddings, database import or additional serverless function is required.

The existing wooden board model includes embedded textures. The Content Security Policy permits the browser to fetch those local blob URLs so the board and two piece colors can render.

The Supabase Auth templates in `supabase/templates/` cover signup confirmation, email change and password recovery. Once the public Cedar logo URL in the templates serves the PNG, apply the corresponding HTML bodies under Authentication → Email Templates. Retain the existing SMTP configuration and Supabase confirmation URL tokens.
