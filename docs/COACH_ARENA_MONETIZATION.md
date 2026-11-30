# Coach Arena monetization and cost controls — proposal only

**Status:** Design proposal, **NOT LIVE**. No payments, ads, tier purchases, or paid model hosting are enabled by this document. Cedar Chess's ordinary Play mode remains free and unmodified; this only applies to optional Coach Arena services.

## Model architecture
- **Chess truth:** existing Stockfish 19 Cloud Run MCP, chess.js and supported Syzygy endgames.
- **Coaching LLM:** adapter for Groq or Gemini/Vertex AI; route cheaper queries to a lower-cost model, expensive reasoning only when warranted; chess RAG index supplies selected passages.
- **Speech:** browser-side speech recognition and TTS for Lite where supported; possible enhanced Chatterbox-Turbo/alternative expressive TTS tested for cost, latency and ongoing support. The original Resemble AI Chatterbox project was archived/retired in August 2026, so don't assume ongoing maintenance. GPU Cloud Run must be profiled against expected paid usage.
- **Storage:** Cloud SQL or another persistent ledger for durable per-user balances, entitlements, rate limits, spend tracking and optional consented memory. Keep original browser-local chat fallback.
- **Main caution:** no provider supplies unlimited free capacity. Model credits and ad revenue do not eliminate server costs.

## Planned tiers (limits and prices illustrative until benchmarks)
| Tier | Access | AI usage | Speech | Analysis |
|---|---|---|---|---|
| Cedar Lite | Free | small daily allowance | local/browser fallback | local and bounded server engine |
| Cedar Advanced | one-time 24-hour pass or optional explicit daily subscription | fixed daily credits, no unlimited inference | enhanced voice subject to minutes/credits | deeper controlled review |
| Cedar Master | higher-priced 24-hour pass / future subscription | larger fixed daily credits with explicit per-action limits | expressive speech and longer allowance | deeper review and personalized training |

Do not call a tier "unlimited": use explicit balances per day and separate per-minute/second analysis caps. Credits should expire per clearly disclosed terms. User should see remaining balance and exact consumption before expensive requests.

## Credits and payments
- Paystack local pricing should be checked at go-live (currently 1.5% + NGN 100, with NGN 100 waived for transactions below NGN 2500). Paystack supports daily billing intervals, but launch with a one-off 24-hour pass by default to avoid surprise recurring charges. If daily auto-renew is ever offered, disclose it unmistakably and provide cancellation.
- Payment callback/client success is insufficient: verify via Paystack server API and verified webhooks; deduplicate by transaction reference, then atomically grant a single entitlement/credit bundle.
- Tables: coach_plans, coach_entitlements, coach_credit_ledger, coach_usage_reservations, coach_payments, coach_ad_rewards. Use immutable ledger events, unique idempotency keys and row-level account access controls.
- When user initiates a model/TTS request: authenticate -> validate plan -> atomically reserve estimated credits -> enforce per-user/concurrent limits -> invoke provider -> settle actual usage or refund unused reserve. Protect against retries and interrupted streaming.
- No token/voice costs charged to user for failed service requests. Ensure no double-credits for retries/refunds.
- Set independent provider budget/spend limits, plus hard application-level daily caps. Use eligible Google Cloud spend-cap budgets when available, but note some fixed storage/compute costs continue even after a cap is enforced.
- Cache identical FEN evaluations, theory passages, and reusable audio when licensing permits. Use client TTS and local analysis for users who exceed paid limits.

## Voluntary rewarded ads
- **Optional**, never interrupt live coaching, block existing Play, or force ad viewing. Put the action inside a small "Get more credits" drawer, shown when the user chooses it.
- Use Google Ad Manager rewarded web inventory with its supported reward event/verification, or AdSense Offerwall for access entitlements where suitable. Do not assume an AdSense Offerwall grants arbitrary wallet credits automatically.
- Rewards are restricted to non-transferable, non-cash Cedar-only service entitlements. Do not allow withdrawal, crypto conversion, gift cards, transfers, or trading between users.
- Grant reward only for verified completed event; duplicate-proof receipt, daily user/device cap, abuse checks, ad-network policy compliance. Clear opt-in and exact reward disclosure before showing ads.
- Start with a tiny cap of Lite-only credits per day. Never let rewarded ads unlock unlimited Enhanced/Master voice generation.
- Ad fill, eCPM, geographic demand, blocked ads, and advertiser payment are uncertain. Do not promise profitability or use ad impressions as guaranteed revenue. Measure ad yield *net of* added inference cost.

## Interface
Keep compact drawers: "Coach Credits", "Get a Day Pass", "Watch an Ad for Credits" and "Usage History". Display current tier, balance, reset date, 24-hour pass expiry, model request costs, and whether enhanced voice is unavailable. Paid controls and ad buttons must remain disabled/hidden until verified live and compliant.

## Release gates
1. Measure actual per-turn LLM tokens, per-minute STT/TTS costs, GPU/CPU latency, and user concurrency.
2. Decide prices/credit conversion using measured cost plus payment fees and target margin; define refund and expiration policy.
3. Deploy persistent accounting and rate limits before enabling paid inference.
4. Verify Paystack test mode payment and webhook idempotency.
5. Pilot rewarded ads in policy-compliant testing mode; measure revenue versus incremental inference costs.
6. Confirm fairness, accessibility, consent/privacy, and app/browser behavior before general release.

References: https://paystack.com/docs/payments/subscriptions/ ; https://paystack.com/pricing ; https://support.google.com/admanager/answer/7496282 ; https://support.google.com/admanager/answer/9116812 ; https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps ; https://github.com/resemble-ai/chatterbox
