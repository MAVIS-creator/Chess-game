# Cedar execution state

## December 2, 2026

- Last verified deployed source is `31d5eff33d99d556567543b1af85fd5df75b9117` in PR #19. Vercel preview deployment is `dpl_EudK3Fxk9pRkmeVRvyU1iSW2ZGPj`.
- Signed-in Mavis shows Cedar Ultra, 99 turns remaining after one request, and 359 credits. Hosted service-role entitlement lookup returned true for the confirmed owner and false for an unrelated UUID. Authenticated browser roles cannot execute the helper. Master accounting provides 100 turns, 1,800 seconds of voice, 25 reviews and 360 daily credits. Public Advanced and Master plans are disabled.
- Hosted policy is enabled at $35 monthly, $1 daily, $15 monthly per provider and $5 emergency reserve. Lite and Kokoro rates were already active. Activated zero-cost Deep and Master model and rate rows, with 30-day validity. Lite, Deep and Master returned signed-in preview responses. Each settled at $0 provider cost. Deep used 1,097 input and 56 output tokens. Master used 1,127 input and 237 output tokens. Both returned Cedar knowledge citations.
- The preview browser denied microphone access. The next code revision uses plan-aware synthesis for typed replies when Read replies aloud is enabled, with cancellation and device fallback. It also uses a neutral label while plan data loads.
- Kokoro's private 4-vCPU revision was previously verified ready. This checkpoint has no browser playback or voice settlement evidence. Chatterbox and Vertex rates were not activated. No new paid infrastructure or paid provider call was initiated. Cumulative settled infrastructure expenditure remains unreconciled.
- GitGuardian's historical finding is documented in CEDAR_PUBLIC_LAUNCH.md. The current check still requires incident-level review. PR #19 has not been merged.

Next execution step: open the exact new preview, sign in as Mavis, enable Read replies aloud, submit one short coaching prompt, and verify playback plus a settled Kokoro operation. Verify GitGuardian against the exact head before merge. Emergency feature rollback is to disable the affected rate row. Disable both `cedar-deep` and `cedar-master` model and rate rows to reverse this stage's activation.

## December 2 typed voice checkpoint

- Preview `dpl_4VqjjE8DehQT6fMxrQsbtYkQGNxx` served `c71e51054d47a35647e00daeebea4343973e4129`. Signed in as Mavis Ultra, enabled Read replies aloud and sent one typed castling question.
- Cloud Run started Kokoro at 21:31:38 UTC, passed model readiness at 21:32:59 UTC and completed first chunk synthesis at 21:33:08 UTC. Synthesis and encoding took 8.024 seconds, and Supabase settled 11.025 seconds of generated audio in 90.35 seconds end to end. The ledger recorded $0.000884, which excludes startup. Browser first-playback instrumentation was unavailable in the browser automation scope.
- Added wall-clock billing for Kokoro in the voice gateway to account for startup and transport within the reservation. Added response-based cancellation and a backpressure-aware pipe to the Chatterbox proxy source. The existing private proxy is ready, its Spot T4 was stopped, and there was no GPU wake during this checkpoint.
- Playwright passed all 90 fixture checks, including simulated recognition input and microphone denial. The exact `c71e510` CI build and Vercel checks passed. GitGuardian returned one finding with zero annotations or path details. A reviewer must match the incident in GitGuardian before closing it. The two historical navigation labels were independently confirmed to be UI text.
- GCP billing is enabled. Credit eligibility and cumulative spending remain unverified. Vertex, Chatterbox, public paid plans and checkout remain disabled. Test the new Kokoro settlement on the next exact preview and profile startup before promoting voice. Production home was reachable. PR #19 is still open.

### GitGuardian evidence

The `c71e510` check (143796086687) links GitGuardian incident 42435629, occurrence 320261267, Generic Password, `src/hub/hubHome.ts` at `e07c1e1f3e2972fc4a4f27c383c6aa46a846c3db`. Source inspection shows the account navigation label on line 78 passes plain text to a button with the existing `hub.onAccount` callback. The second historical match in `hubPersonal.ts` is also an account navigation label. Both current labels now use Manage sign-in settings. No credential was present in either label. Historical occurrence disposition remains open in the scanner.

### Voice preparation and playback checkpoint

- Prior cold Kokoro request spent 7.54 seconds verifying artifacts, 54.51 seconds importing dependencies, 3.55 seconds loading the network and 4.54 seconds initializing the phonemizer. Preparation now starts once per visit when a player opts into voice, retaining scale-to-zero and the existing metered reservation. Typed replies can use device speech while preparation runs, and no paid fallback is issued after a partial playback.
- Added replay of the latest response and a first-playback status populated by the actual media event. The client falls back if first playback exceeds 18 seconds. The browser callback records elapsed time from the submitted question or replay. This is a latency mitigation, not a verified reduction in Cloud Run startup.
- Recovered and checked nine previously generated WAVs in the shared voice review archive, including the certified 4-thread Kokoro cutover and T4 FP32 expressive benchmark. The archive includes original timing data and a checksum manifest. New direct calls are gated on verified temporary invoker identity. No GPU instance was started by the sampling attempts that failed at token minting.
- Exact `a712a072df21d3813eb5eac355d6f1a82a6ceb2f` CI and Vercel passed. GitGuardian still links incident 42435629, occurrence 320261267. No scanner exception or branch protection was changed.

## December 3 expressive voice continuation

Production baseline is PR #19 merge `7a58c7e80702782e4af1f4a04b5c59f339b6cfa5`. Vercel deployment `9D6Gta1RLayAXUyzY8RM7LUm4C31` served the updated Coach assets. Public home, Coach and sitemap returned HTTP 200. Signed-out account access returned 401. This continuation does not change hosted rate or membership settings.

The owner accepted the laughter and chuckling in the archived FP32 T4 sample. For that recording, the worker reported 1.065 seconds to first audio, 7.455 seconds synthesis, 13.06 seconds audio, 0.571 real-time factor and 3,265 MiB peak GPU memory. These timings exclude browser, gateway and VM startup. The reference was synthetic Kokoro af_heart, documented as Apache-2.0, SHA-256 `5381e5f4f8ea8267e0c7b15bbc9bd641f23e3e99f799df98312608123ee53a27`.

The pinned tokenizer defines laugh, chuckle, sigh, gasp, groan, cough, clear throat, sniff and shush. It also defines angry, fear, surprised, whispering, dramatic, crying, happy and sarcastic. Token presence does not establish audio quality. The pinned Turbo source ignores generation-time exaggeration, CFG and min-p. The production routing allowlist now keeps only the owner-reviewed laugh and chuckle, one cue per response. Coaching instructions vary delivery with game outcomes and keep corrections supportive. Other known cues are stripped from ordinary chat and synthesis. New expression and long-form samples are pending.

The prior direct sampling identity check returned 403 even with a temporary conditional token-minting grant, which was removed. No new GPU spend is recorded in this checkpoint. The next integration check is a bounded preview request using the existing Vercel WIF identity, with GPU lifecycle metering and a verified stop, followed by listening review before enabling additional expressions. Vertex credit eligibility and paid checkout remain unverified. GitGuardian incident 42435629 occurrence 320261267 awaits authorized scanner disposition.

## December 3 membership request continuation

Based on production merge `89021e55a2306f1e1e0074dabd2ad9ef4d7431b1`. Lite remains the default and can use all three free chat models. Advanced and Master are enabled for grants and the live checkout catalogue remains empty.

Added allowance-specific Coach Arena dialogs, with draft recovery, daily deduplication and a link to plan comparison. Provider and platform failures do not show an upgrade action. Updated signed-in membership enquiries to show the hosted allowance and pricing fields, explain manual review, and continue in the user's private support thread. Fixed an undefined request-limit variable. Hosted PostgreSQL now enforces one unresolved membership request per tier for each player, including concurrent submissions.

The existing request inbox, thread replies and timed grants remain in use. Automatic membership approvals, richer status transitions, notification acknowledgments, email delivery retries and scheduled reminders still require implementation. Chatterbox remains gated while private worker access and lifecycle accounting are verified.

## Membership review continuation after PR #21

Main baseline: `8bbd333faaa83729cb194ac8be41fb085433b500`. Added a dedicated owner review tab, pending count, complimentary timed approval, decline, and requests for information. Final decisions, existing entitlement grants, player-visible thread messages and audit events are written within one database transaction. Existing grant email behavior is reused.

Supabase applied the additive membership decisions migration. The local PGlite rehearsal used a fixture grant RPC to verify owner authorization, information state, single approval, audit and blocked direct authenticated execution. No real membership or payment was created. Paid approval workflows, notification center, scheduled announcements and signed-in production verification remain open.

The T4 remained terminated. The existing instance metadata includes a Docker GPU boot script with health and shutdown commands. The SSH diagnostic enabled Network Management but the immediate connectivity check returned SERVICE_DISABLED during propagation. Next, retry the diagnostic with an ephemeral workspace key, inspect guest diagnostics, and validate the existing startup path before a billed test. No GPU runtime expenditure was incurred in this continuation.

## Running T4 recovery and request notifications

Baseline: `322ee7a5bdc8c725b61a9f82d83c3b2efd975dd6`. A bounded boot of the existing Spot worker confirmed the Google guest agent, SSH daemon and Docker were active. SSHD had public-key authentication, PAM and Google's authorized-keys helper configured. The guest successfully accepted an expiring OS Login key over IAP and allowed authorized Docker inspection. The Cloud shell's system SSH include had invalid ownership or permissions. Use a workspace-scoped key and `--ssh-flag='-F /dev/null'` with gcloud in this environment. No new IAM grants were needed.

The existing model image became ready on the Tesla T4. A separate validation process using the same image and approved reference loaded the pinned model in 84.85 seconds and verified CUDA and `torch.float32`. This cold load is a substantial share of the proxy's 115-second synchronous synthesis readiness window. Do not activate GPU routing until authenticated proxy streaming, settlement and idle shutdown are verified end to end.

The additive request-notification migration reuses the existing private notification centre. Initial membership requests and staff responses now create private notices in the same transaction as the message. The Account Hub header bell displays the total unread count and links to the existing notification history. Fixture database checks covered recipient scope, deduplication, staff replies and a decline. The production signed-in notification journey, scheduled announcements, paid review, and mail delivery remain open.

## Asynchronous Chatterbox continuation

Baseline PR #23 merge `ce0fcb04b89c04af028190b349df752e8837c193`. Previous isolated T4 run generated five FP32 WAVs and measured 144.32 seconds of cold model load. The private proxy's effective Direct VPC configuration uses the default network/subnet and private-ranges-only egress. The existing internal firewall rule admits TCP from the default private address range. This configuration inspection is not proof of successful private streaming.

Proxy source now has an explicit asynchronous preparation endpoint that submits an idempotent Compute Engine start operation. Health reads are side-effect-free and warm synthesis never starts a stopped VM. Worker preload progress is visible over the authenticated health endpoint. The gateway bypasses an unready GPU before any synthesis reservation and can select Kokoro. Fixture tests cover duplicate start request IDs, stopped and loading phases, identity failure, busy and warm streaming. The Cloud Run proxy and worker image have not been replaced. Signed-in browser preparation and end-to-end accounting for the GPU session remain prerequisites to activation. No GPU was started in this continuation.

Hosted Supabase has an active hourly expiration reminder job. It publishes private Account Hub notices within 24 hours before expiration and after expiration, suppresses covered renewals, and uses stable event keys. Fixture tests verify the upcoming, elapsed, revoked, renewal and duplicate cases. This job publishes in-app notices. Email expiry delivery remains outstanding.

## CPU-only Coach Arena and expiration email continuation

Baseline `0150674` (PR #24). No GPU boot or paid live benchmark was authorized for this continuation.

Coach Arena now chooses guidance from the question and board context without a manual mode selector. The server replays up to 24 SAN moves from a supplied history anchor and accepts them only when the replay reaches the current FEN. Stale replies are discarded if the board changes during a request. The optional practice commentary makes factual remarks about checks, captures, promotions and completed games, with cooldown and ongoing audio/turn guards. It does not judge moves without engine evidence or supply live competitive assistance.

Premium voice routing tries a genuinely ready expressive worker at each utterance boundary and retains Kokoro as the pre-reservation fallback. This does not activate GPU starts or implement recovery after a paid expressive attempt. The deployed Lite plan and cost reservation RPC still require a neural voice entitlement. Existing reviewed laugh and chuckle remain the production allowlist. Sigh and gasp need listening acceptance.

The expiry job now includes membership name and UTC expiration time and queues independent Brevo delivery records. The sender revalidates the entitlement and renewal before delivery, retries a rejected rate-limit response at most once, and retains unknown outcomes for review. The private scheduler endpoint reuses the admin function and requires a server-only `CEDAR_MAIL_CRON_SECRET` of at least 32 characters. A production scheduler and approved test mailbox delivery are pending.

Benchmark readiness remains blocked by the absence of a bounded shared GPU-session reservation and settlement contract, durable lease/heartbeat and emergency stop controls, browser start orchestration, and proxy/image cutover. The existing voice preparation ledger permits only Kokoro with a 45-second reservation. Do not repurpose those reservations for GPU VM runtime. The `$50` cumulative setup ceiling has not been reset.

### Browser-triggered expressive preparation workaround

An explicit Read aloud or Live Talk opt-in can request expressive preparation for a server-verified Master or Ultra account. Eligibility, a current infrastructure rate and a shared cost reservation are checked before posting a private start request. Readiness polling is bounded and runs alongside the existing Kokoro path. The fixture database verified Master and Ultra sharing one full-session hold, Lite denial, missing rate denial, daily limit enforcement and the policy kill switch.

`COACH_GPU_BROWSER_PREPARE_ENABLED` remains off. The GPU reservation migration is prepared for review, not applied. Holds are conservative and need a controller to reconcile against trusted VM runtime. The host must enforce a hard maximum within the 600-second reservation even on startup or worker failure before enabling the route. The existing model and proxy have not been cut over, and no GPU was started for this change.

## PR #28 continuation: private proxy acceptance recovery

Synchronized to main `e4baba9` in a new worktree. Earlier dirty worktrees were preserved. The existing retry artifacts contain five completed private-proxy streams (neutral, laugh, chuckle, sigh, gasp), with verified request IDs and ten WAV chunks. First observed provisioning was 15:34:25 UTC and authenticated readiness was 15:38:36 UTC. Completion runtime was 10.00 seconds for the first request and 1.04–1.23 seconds for the next four. GCP reports `TERMINATED`, with 298.746 seconds between its last start and stop timestamps. This is observed VM activity, not an invoice amount, a browser first-audio measurement, or proof of session settlement.

Updated the benchmark poll window, and kept transient RUNNING networking errors distinct from fatal authentication errors. Kokoro retry is limited to a known pre-inference rejection and occurs before any playback. Added practice-only automatic Stockfish feedback for a large search-depth-limited evaluation drop, rejecting stale positions and observing the existing speech/cooldown limits.

Hosted accounting inspection found no stuck reserved operations. Two uncertain operations (chat and Kokoro preparation) were left intact for reconciliation. No new GPU boot was needed or issued. The available Supabase Vault and earlier Google Secret Manager inventory did not establish an authorized Brevo credential. Production mail scheduler remains paused, pending configured sender, verified provider secret and approved test recipient. Signed-in integrated playback and full GPU session settlement remain outstanding.

## GPU runtime reconciliation and repository cleanup

Closed redundant PR #27 after confirming its files were incorporated into merged PR #29. Reused the completed private-proxy T4 benchmark rather than incurring another cold boot.

The private proxy now reports observed start and stop timestamps only for a stopped VM. The service-only settlement RPC uses those timestamps, associates the stop with a recent GPU reservation, and records provision-to-stop duration. It retains unmatched or over-bound holds and refuses another start while an older hold cannot be verified. Timing fixtures covered overrun, idempotency, charge calculation and authorization. Reconciliation occurs when an eligible browser checks a stopped worker or requests another start. An independent scheduled reconciliation and signed-in acceptance still need verification.

Google's public Iowa Spot price snapshot was USD 0.102045/hour for n1-standard-4 plus USD 0.21/hour for one T4. Rounded upward, the VM reservation rate is 87 micro-USD per second. This is infrastructure list pricing, excluding disk, egress, proxy and taxes, and it expires in 24 hours because Spot rates can change. It does not establish invoice spend. The separate Cloud Run proxy rate is 26 micro-USD per second based on the deployed 1 vCPU and 256 MiB and Google's request-based list prices. Per-turn accounting measures proxy wall time. VM startup and runtime use the infrastructure reservation. Premium activation still requires an integrated entitlement, switching and settlement test.

Supabase Auth custom SMTP delivers authentication messages. An app mail worker needs an authorized transactional credential from the same provider to reuse it, even if hosted as an Edge Function. No working auth SMTP settings were modified. The scheduler remains paused pending an approved sender credential and mailbox delivery.
