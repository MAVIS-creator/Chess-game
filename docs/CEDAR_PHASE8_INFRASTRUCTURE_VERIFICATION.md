# Phase 8 infrastructure verification

## Vercel repair

The owner supplied the failed preview evidence for `b5bdd0b`. Hobby accepts at most 12 Serverless Functions. Using Vercel CLI 48.12.1 and equivalent local Vite project settings, the baseline artifact contains **19** functions. Seventeen served public API routes. `coachTheory.js` and `coachKnowledge.generated.js` were also emitted. Seven underscore-prefixed helper modules were not counted by this builder.

The repaired artifact contains **10** functions under `.vercel/output/functions/api`. They are `[route]`, `cedar-admin`, `coach-admin-payments`, `coach-bachs-webhook`, `coach-batch`, `coach-payments`, `coach-research`, `coach-voice`, `coach` and `engine`. `api/[route].js` serves eight fixed public paths through a path allowlist. Existing request objects reach their original handlers, preserving query strings, request body parsing and authorization. Administrative data and payment administration retain separate entry points. The webhook receives raw bytes directly. The generated routing table checks static paths first and routes the dynamic API segment before the API 404. SPA rewrites remain limited to the three auth pages.

Run `npm run check:vercel-functions` for the source check. Run `vercel build` in a checkout linked to the target preview and then `npm run check:vercel-functions -- --built` to verify generated directories. Both the source and artifact checks enforce the 10-function target.

The MAVIS connector confirmed team `maviss-projects-b1b6d60e` but returned HTTP 404 on the project lookup for `chess-game`. Project listing showed only `mind-control` and branch deployment listing was empty. The local Vercel fixture established the builder count without hosted environment credentials. After the push, GitHub reported a successful Vercel preview for `55e918afbc09855e4a5688cd47e0a1b6a0225397`. The preview returned HTTP 302 to Vercel Authentication. Project and deployment lookup through the connector still returned 404. The exact preview is available to authorized MAVIS users. [Vercel preview](https://chess-game-git-feature-cedar-co-d36fbf-maviss-projects-b1b6d60e.vercel.app)

Vercel Hobby is for personal, non-commercial use. Keep checkout disabled. A compliant Vercel paid plan or a costed commercial deployment on scale-to-zero Cloud Run with equivalent routing, secrets and operational safeguards is required before commerce. No plan upgrade was made. [Vercel Hobby plan terms](https://vercel.com/docs/plans/hobby)

## Verification

- Node 22.23.5 local Vercel build passed. The build ran the chess controls, ten contrast pairs, 29 Node tests and the voice lifecycle checks. The API matrix exercised the routes, wrong methods, unauthenticated responses and attempted query-based dispatch changes.
- The isolated PostgreSQL-compatible PGlite tests exercised the pending migration, duplicate requests, reservation races, role privileges, refunds, pricing expiry and payment fulfillment. Python transport and theory-ingestion fixtures passed 3 tests. Production npm audit reported zero vulnerabilities.
- GitHub Actions run `46333371804` passed for the first Phase 8 commit. GitGuardian separately flagged two historical generic-password matches on Account Hub UI button lines. The flagged lines are UI code without credential assignment. The scanner check remains unresolved in GitHub. Chromium passed 75 fixture scenarios across desktop and mobile, covering Play, public navigation, sign-in and registration views, Coach, Hub, Support and staff access denial. These checks used fixture sessions and provider responses.
- No commercial checkout, live Bachs payment, public premium model, Google workload identity or application feature flag was enabled by this repair.

## GCP CLI and inventory

Google Cloud SDK 591.0.0 was restored under `/workspace/tools/google-cloud-sdk`. Google CLI sign-in succeeded, and `scripts/cedar-gcp-preflight.sh` verified `joint-inspection-510310`, number `567370443508`, in `us-central1`. Billing linkage reports enabled. Cloud Run listed `chatgpt-stockfish` at ready revision `chatgpt-stockfish-00009-njl` and `attendance-monitor-controller`. Artifact Registry listed `cloud-run-source-deploy`. The project had no Cedar voice service in the region during inventory. Stockfish configuration and traffic were untouched. The project IAM probe confirmed Cloud Run create, update and delete, Artifact Registry create and upload, Cloud Build create, storage bucket create and service account create. Compute Engine lists one regional L4 quota with zero usage. Cloud Run separately lists L4 allocation in the region; the effective limit and physical capacity were not verified. Billing account details and budgets returned PERMISSION_DENIED. Available credits are unverified. After the owner directed staging to start, one bounded storage reservation was opened. No GPU, managed build or paid inference was started. A public Stockfish health request timed out, so the inventory does not establish endpoint response latency.

The intended voice configuration remains private IAM, L4, 4 vCPU, 16 GiB, minimum 0, maximum 1, concurrency 1 and a 120-second synthesis watchdog. No keep-alive jobs. Use a verified private image or a regional private object store mounted or copied under IAM, with model hashes checked before loading. Baking weights into the image makes the load path deterministic but increases each image push and image storage. A pinned private bucket can avoid duplicating weights for application revisions, with request and model-read startup overhead. Measure both cold paths before choosing for production.

## Artifact staging and benchmark

The owner approved a USD1 reservation for regional staging. The private Standard storage bucket `gs://joint-inspection-510310-cedar-phase8-artifacts` has public access prevention enforced, uniform bucket IAM, two-day object expiry and no soft-delete retention for these disposable artifacts. Both private model prefixes were verified after upload. There are 14 objects totaling 3,315,420,467 bytes including both checksum manifests. Model loads must also verify the SHA-256 manifests before serving traffic.

Chatterbox runtime staging is allowlisted to the mean-flow decoder, Turbo weights, embedding weights, bundled conditioning and tokenizer files needed by the pinned loader. The alternate 1 GB decoder is excluded. The staging script checks publisher SHA-256 hashes for the large files and streams hashes and sizes for the manifest. The reference source was reviewed at `ab55923c27757c90cfcc407baa57dc25a7d25217`. The retired upstream project, pinned PyTorch 2.6 CUDA base, transitive dependencies and default/reference voice rights still need an end-to-end release review. The existing production-intended service requires a verified female reference. No arbitrary source voice was used. The nine pinned runtime files were downloaded and hashed, with 2,987,680,596 payload bytes. Actual downloaded files, individual sizes and hashes are in the [Chatterbox manifest](cedar-verification/phase8-chatterbox-artifact.json). No Chatterbox inference or image build was completed. [Chatterbox model](https://huggingface.co/ResembleAI/chatterbox-turbo)

Kokoro was downloaded from `hexgrad/Kokoro-82M` at `f3ff3571791e39611d31c381e3a41a3af07b4987`. Publisher metadata declares Apache-2.0. The CPU test used the publisher-distributed `af_heart` voice and no cloning reference. The local artifact directory is `/workspace/tools/cedar-bench/kokoro`. Total verified download is 327,738,002 bytes. [Kokoro model](https://huggingface.co/hexgrad/Kokoro-82M)

| File | Bytes | SHA-256 |
|---|---:|---|
| config.json | 2,351 | `5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f` |
| kokoro-v1_0.pth | 327,212,226 | `496dba118d1a58f5f3db2efc88dbdc216e0483fc89fe6e47ee1f2c53f18ad1e4` |
| voices/af_heart.pt | 523,425 | `0ab5709b8ffab19bfd849cd11d98f75b60af7733253ad0d67b12382a102cb4ff` |

Reproduce with Python 3.12, CPU Torch 2.10.0, Kokoro 0.9.4, Misaki 0.9.4 and spaCy `en_core_web_sm` 3.8.0. Download the three files from the exact revision's `resolve` path, check table hashes, install the named dependencies from official registries and run `HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python scripts/benchmark-kokoro-cpu.py MODEL_DIR OUTPUT_DIR`. The six WAVs and timing data were generated locally. The repository retains the [raw benchmark JSON](cedar-verification/phase8-kokoro-cpu.json). Binary weights and audio remain outside Git.

Measured 3.70 s model load and 8.58 s local process startup through readiness, with peak RSS 1.69 GiB. Six sequential requests generated 4.63–20.00 s of speech per request, first audio in 1.60–3.54 s, and synthesis in 2.22–11.17 s. Real-time factor was 0.44–0.84. The short, medium and long samples cover opening play, tactics, castling, pawn structure and rook endgames. The benchmark measures chunk production in a CPU process. A [second CPU probe](cedar-verification/phase8-kokoro-cancellation-concurrency.json) stopped generation after the first yielded chunk, completed a new turn, and ran two overlapping requests in 3.08 s. This tested cooperative local cancellation between chunks. Hosted transport latency, preemption of work already running and human-rated pronunciation remain unverified. Existing microphone denial, stale-turn protection and browser fallback were tested with fixtures.

## Budget, hosted database and payment

The owner authorized a phase-wide **USD50** maximum, with **USD40** for planned work and **USD10** in reserve. Reserve the full worst-case charge before each billable operation, include outstanding requests and delayed charges, and stop paid starts at USD40 projected cost. A quota or billing budget alert cannot enforce a hard dollar cap. The storage stage has a USD1 open reservation and USD49 remains unreserved. Estimated storage and object operation charges are below USD0.05 for this staging window. Settled invoice spend is unknown. No GPU, Cloud Build or paid provider charges were initiated. This excludes any separately metered Codex workspace charges. No new recurring commitment was made. The application policy still has the USD30 monthly ceiling, USD5 emergency reserve, USD1 daily limit, USD15 provider ceiling and concurrency controls from the existing serialized ledger. Fixture tests cover stale rates and unknown-cost holds. The USD30 target is not yet a measured monthly forecast.

For an illustrative CPU comparison at USD0.000018 per vCPU-second and USD0.000002 per GiB-second, two vCPUs and 2 GiB with the measured Kokoro RTF would cost about USD0.0011–0.0020 per audio minute for active compute alone. The estimate excludes startup, idle retention, storage, build, egress and provider fees. It is not an invoice estimate. At USD0.0001867 per L4 second plus the same illustrative CPU and memory rates, 4 vCPU and 16 GiB would cost about USD0.0174 per allocated minute before storage and builds. Chatterbox cost per generated minute requires measured synthesis and retention. [Cloud Run pricing](https://cloud.google.com/run/pricing)

Supabase project `krhayreuszwjdvwwwbmf` was inspected read-only. The existing Cedar tables, including the staff-role and audit tables, have RLS. The five new tables, two new payment columns and six new RPCs were absent. The `20261129235827_cedar_coach_cost_voice_controls.sql` migration passed the isolated database fixture. Hosted backup and actual-hosted-schema staging restore were not established. The live migration and database role data were left untouched.

The hosted staff roles had zero owners. Neither GitHub's immutable MAVIS-creator ID nor the verified GitHub addresses matched a Cedar Supabase Auth record in the lookup. No UUID was invented and no role was provisioned. The existing owner bootstrap and audit flow still applies once a verified Cedar account exists.

Public catalog checks found both exact OpenRouter GPT-4.1 IDs at context length 1,047,576 tokens. Listed input and output rates per million tokens are USD2 and USD8 for GPT-4.1, and USD0.40 and USD1.60 for Mini. Groq documents GPT-OSS 20B and Whisper Large V3 Turbo. Google documents Gemini 2.5 Flash with 1,048,576 input and 65,536 output tokens. A catalog listing does not establish account entitlement or a working call. Live model and Bachs sandbox calls require credentials in an authorized secret scope. No provider or merchant values were present in the terminal environment. Existing model routing, Stockfish authority, budget settings and safe payment defaults were preserved. Session, payment and tier verification in this phase is fixture evidence only.

## Rollback and cleanup

For a source rollback, use the following only when the two Phase 8 commits are the branch tip. If later commits exist, select the two Phase 8 SHAs explicitly and revert newest first.

```sh
git switch feature/cedar-coach-classroom
git log -2 --oneline
git revert --no-edit HEAD 55e918afbc09855e4a5688cd47e0a1b6a0225397
git push origin HEAD:feature/cedar-coach-classroom
```

No hosted schema was changed. To remove the temporary model objects and staging bucket after testing, run `gcloud storage rm --recursive gs://joint-inspection-510310-cedar-phase8-artifacts --project joint-inspection-510310`. The configured lifecycle automatically expires objects after two days. A future approved migration must capture a recoverable backup and explicit object/data rollback before application. If the named disposable service is later created, safe cleanup is scoped to that service.

```sh
gcloud run services describe cedar-coach-voice-staging --project joint-inspection-510310 --region us-central1
gcloud run services delete cedar-coach-voice-staging --project joint-inspection-510310 --region us-central1
```
