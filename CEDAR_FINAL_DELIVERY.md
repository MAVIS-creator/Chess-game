# Cedar Chess delivery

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
