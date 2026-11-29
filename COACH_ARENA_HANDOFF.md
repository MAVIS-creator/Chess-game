# Coach Arena — narrow implementation handoff

## Product boundary
Cedar Chess remains the chess game. Coach Arena is an **optional additional area** entered from the existing signed-in game menu. Do **not** rebrand the full site, replace its landing page, rewrite gameplay, move repositories, or introduce a new paid deployment by default.

## Current implementation (PR #17)
- `src/coach/CoachClassroom.ts` — interactive legal study board, PGN/FEN import, replay, move experiments, export, classroom chat, browser speech input/output where supported.
- `src/coach/coach.css` — responsive forest/walnut/ivory UI for desktop and mobile.
- `src/main.ts` — menu entry and `?mode=coach-arena` route (legacy `?mode=coach` still accepted).
- `api/coach.js` — authenticated optional coaching endpoint: Groq/OpenRouter/Gemini, bounded inputs, output length, timeout, per-instance burst limit.
- Existing `StockfishEngine` handles engine analysis with cloud-first, local WASM fallback.
- `COACH_AI_ENABLED=0` by default: **do not flip on** until durable limits and provider billing caps are ready.

## Status, not marketing
- Browser turn-taking Live Talk is a preview, **not** full-duplex speech, natural emotional laughter or a guaranteed female neural voice.
- Saved chats are stored on this device only, associated with an account ID but not cloud-synced or encrypted.
- Chess theory RAG contains Cedar original notes; use the developer-only offline PDF preparation script for rights-cleared, reviewed books. No user PDF import exists.
- The existing `allowRequest` rate limiter is memory-only per instance, **not durable paid usage enforcement**.
- Public completed-game username import is available as a limited preview for Chess.com/Lichess; full account OAuth/sync, Cloud SQL learning memory, paywall and expressive neural voice have **not** shipped.
- Capability-chart percentages previously shown were illustrative, not measured benchmarks.

## Codex minimal closing tasks
1. Verify CI/build and one actual mobile and desktop interaction path. Check the board, promotion, PGN variation replay/export, FEN, invalid inputs, keyboard and accessibility; fix only actual defects.
2. Add production-grade usage accounting and spending cap before enabling paid LLM. Keep local analysis and chats working with paid AI off. The frontend should remain useful when offline or the model is disabled.
3. Integrate one tested conversational provider; verify legal move grounding and human-readable explanations with a short real-PGN test.
4. Add a single opt-in persistent learning-profile adapter if Cloud SQL credentials/infrastructure are provisioned; never store private transcripts without consent.
5. Only after the core works, prototype expressive female TTS with an explicit light fallback. Keep Coach Arena optional and the Cedar game unchanged.

### Acceptance criteria
- Main Cedar play still works and its existing test suite passes.
- Import, replay, analyze, and ask about a PGN game inside Coach Arena works on a real smartphone.
- No unapproved paid inference or database resources are silently enabled.
- No tier names or capability percentages are presented as measured/live unless verified.
- Do not expand scope into a new chess platform.

## Planned Coach Arena variants (not activated subscriptions)
Cedar Chess remains a standalone chess game. Coach Arena has three proposed coaching variants, sharing the same identity, chess rules, Stockfish 19/Syzygy engine and theory corpus:
- **Cedar Lite (Free):** standard explanations, PGN replay, limited server-backed conversations, local/browser speech fallback. Play and offline analysis remain available if the daily AI quota is exhausted.
- **Cedar Advanced (Enhanced):** stronger conversational reasoning, more generous *metered* usage, retrieved chess theory, personalized lessons and optional expressive female speech.
- **Cedar Master (Future):** deepest verified game reviews, richer training plans and extended voice interaction subject to budget and capacity.
These are product specifications only; there is no paid entitlement engine, checkout, provisioning, durable quota ledger or subscription enforcement in this branch. Do not display them as purchasable or live until implemented and audited.

### Provider selection and billing
- Groq Free **is not unlimited**; its free Orpheus TTS has a shared daily quota and 200-character maximum per request. It does not offer a documented native full-duplex speech-to-speech model. Implement STT → LLM + RAG + Stockfish → TTS with a local browser fallback.
- `llama-3.1-8b-instant` was shut down for Free and Developer accounts on August 16, 2026; default to `openai/gpt-oss-20b` and verify enabled models per organization. GPT-OSS output must be benchmarked for truncation/reasoning overhead.
- Never enable `COACH_AI_ENABLED=1` simply because Groq provides a free tier; set provider and app-side controls first. Premium subscribers must not consume the same undifferentiated free organization quota.
- Keep `COACH_GROQ_API_KEY` server-only. Use a persistent per-user ledger for tier quotas, model usage, voice seconds/characters, and global budget, with graceful fallback on 429.

