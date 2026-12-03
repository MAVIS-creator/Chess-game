# Cedar Chess — Supabase Activation & Pricing Metadata Handoff

Prepared: 2026-12-02 (`feat/cedar-stitch-foundation`, PR #19).
Scope: Prepared exclusively for hosted Supabase activation (no conflicting local migrations applied; free-only chat and disabled cost policy preserved in code/DB until owner/operator review).

---

## 1. Verified Provider Rates & Model Registry Metadata

| `model_key` | Provider | `model_id` / `provider_model` | Input (`microusd` / 1M) | Output (`microusd` / 1M) | Runtime (`microusd` / sec) | Revision / Provenance | Official Pricing / Docs URL | Operating Bounds | Expected Cost | Current Activation Status |
|---|---|---|---:|---:|---:|---|---|---|---|---|
| `cedar-lite` | `groq` | `openai/gpt-oss-20b` | `0` | `0` | `0` | `groq-free-plan-2026-12-02` | `https://console.groq.com/docs/rate-limits` | Owner Free plan: 30 RPM, 1,000 RPD, 8,000 TPM, 200,000 TPD; `max_output_tokens <= 240`, `reasoning_effort=low` | `$0.00` (Free plan, fail-closed via `COACH_GROQ_FREE_ONLY_CONFIRMED=1` & `reserved_microusd=0`) | Ready for activation in SQL |
| `cedar-deep` | `groq` | `openai/gpt-oss-120b` | `0` | `0` | `0` | `groq-free-plan-2026-12-02` | `https://console.groq.com/docs/rate-limits` | Shared Groq org Free plan (30 RPM / 1,000 RPD / 8,000 TPM / 200,000 TPD); `min_tier=advanced` | `$0.00` | Ready for activation in SQL |
| `cedar-master` | `openrouter` | `openrouter/free` | `0` | `0` | `0` | `openrouter-free-router-2026-12-02` | `https://openrouter.ai/openrouter/free` | 20 RPM, 50 RPD (<$10 lifetime credits) or 1,000 RPD (>=$10 lifetime); enforces `max_price={prompt:0,completion:0}` & nonzero `usage.cost` abort | `$0.00` | Ready for activation in SQL |
| `cedar-kokoro` | `gcp` | `hexgrad/Kokoro-82M` | `0` | `0` | `106` (conservative `110`) | `f3ff3571791e39611d31c381e3a41a3af07b4987` | `https://cloud.google.com/run/pricing` | Cloud Run `us-central1` request-based 4 vCPU (`$0.000024/vCPU-s`) + 4 GiB (`$0.0000025/GiB-s`), `min-instances=0`, `max-instances=1`, `concurrency=1`, `timeout=120s`; `voice_prepare <= 45s`, `voice <= 120s`; `advanced`/`master`/`ultra` | `$0.000106/active s` (`$0.0042–$0.0069/audio min`, `$0.00495` max prepare envelope, before monthly free tier) | Verified live on `cedar-kokoro-staging` (`cutover4t`) |
| `cedar-vertex-research` | `vertex` | `gemini-2.5-flash` (with `thinkingConfig:{thinkingBudget:0}`; fallback/reroute verified: `gemini-3.5-flash-lite`) | `300000` | `2500000` | `14000` (conservative Search Grounding per-request ceiling; 5,000 free/mo) | `vertex-global-2026-12-02` | `https://cloud.google.com/vertex-ai/generative-ai/pricing` | `locations/global` publisher endpoint; `p_seconds_bound=1`, `p_input_bound=16000`, `p_output_bound=300`, rate limit 3/hr/user; `advanced`/`master`/`ultra` | `$0.00555` tokens envelope (`+$0.014` max grounding over 5k free/mo = `$0.01955` max reservation) | Enable when GCP billing/credits confirmed |
| `cedar-flash` | `gemini` (Vertex) | `gemini-3.5-flash-lite` / `gemini-2.5-flash` | `300000` | `2500000` | `0` | `vertex-global-2026-12-02` | `https://cloud.google.com/vertex-ai/generative-ai/pricing` | Requires adding `'cedar-flash'` to `MODEL_ALLOWLIST` in `server/cedar/_coachCost.js` + updating `cedar_begin_operation` if enabled for paid chat | `~$0.00075–$0.00555 / turn` | Keep `enabled=false` until paid chat & GCP credits approved |
| `cedar-chatterbox` | `gcp` | `ResembleAI/chatterbox-turbo` | `0` | `0` | `300` (conservative cap; Spot T4 GCE + proxy is ~$0.05/s–$0.06/hr GPU + 12m idle tail) | `749d1c1a46eb10492095d68fbcf55691ccf137cd` | `https://cloud.google.com/compute/gpus-pricing` | Private Cloud Run proxy (`cedar-chatterbox-staging`, `us-central1`) -> Spot `n1-standard-4` + `nvidia-tesla-t4` (`cedar-chatterbox-gpu`, `us-central1-a`), 12-min idle auto-shutdown; cold wake (~155–180s) falls back to Kokoro/browser, warm RTF `0.590` (`2.832s` first audio); `master`/`ultra` | `~$0.15–$0.20/active hr` + 12m idle tail (`<= $0.0003/s` SQL cap) | Verified live (`COACH_PRIVATE_GPU_ENABLED=1` in Vercel); enable SQL rate after cost review |

---

## 2. Exact SQL for Hosted Supabase Activation

> Run in Supabase SQL Editor only after verifying backup/snapshot status and owner role assignment (`coach_admin_roles`).

### Step A: Activate Free Chat Models (`cedar-lite`, `cedar-deep`, `cedar-master`) + Kokoro Natural Voice (`cedar-kokoro`)

```sql
begin;

-- 1. Ensure free chat model metadata matches free-only allowlist and enable them
update public.coach_models
set provider = 'groq',
    provider_model = 'openai/gpt-oss-20b',
    display_name = 'Cedar Lite · GPT-OSS 20B',
    enabled = true,
    updated_at = now()
where model_key = 'cedar-lite';

update public.coach_models
set provider = 'groq',
    provider_model = 'openai/gpt-oss-120b',
    display_name = 'Cedar Deep · GPT-OSS 120B',
    enabled = true,
    updated_at = now()
where model_key = 'cedar-deep';

update public.coach_models
set provider = 'openrouter',
    provider_model = 'openrouter/free',
    display_name = 'Cedar Master · Free Model Router',
    enabled = true,
    updated_at = now()
where model_key = 'cedar-master';

-- Keep Vertex Flash chat off until GCP credits & non-free chat approval
update public.coach_models
set enabled = false,
    updated_at = now()
where model_key = 'cedar-flash';

-- 2. Stage and enable verified rates (valid for 90 days; review periodically)
insert into public.coach_provider_rates (
  model_key, provider, model_id,
  input_per_million, output_per_million, per_second,
  source_url, revision, valid_until, enabled
)
values
  ('cedar-lite', 'groq', 'openai/gpt-oss-20b', 0, 0, 0,
   'https://console.groq.com/docs/rate-limits', 'groq-free-plan-2026-12-02', now() + interval '90 days', true),
  ('cedar-deep', 'groq', 'openai/gpt-oss-120b', 0, 0, 0,
   'https://console.groq.com/docs/rate-limits', 'groq-free-plan-2026-12-02', now() + interval '90 days', true),
  ('cedar-master', 'openrouter', 'openrouter/free', 0, 0, 0,
   'https://openrouter.ai/openrouter/free', 'openrouter-free-router-2026-12-02', now() + interval '90 days', true),
  ('cedar-kokoro', 'gcp', 'hexgrad/Kokoro-82M', 0, 0, 110,
   'https://cloud.google.com/run/pricing', 'f3ff3571791e39611d31c381e3a41a3af07b4987', now() + interval '90 days', true)
on conflict (model_key) do update set
  provider = excluded.provider,
  model_id = excluded.model_id,
  input_per_million = excluded.input_per_million,
  output_per_million = excluded.output_per_million,
  per_second = excluded.per_second,
  source_url = excluded.source_url,
  revision = excluded.revision,
  valid_until = excluded.valid_until,
  enabled = excluded.enabled;

-- Keep Chatterbox & Flash disabled until operator approves GPU Spot T4 wake/idle budget and paid Vertex chat
update public.coach_provider_rates
set enabled = false
where model_key in ('cedar-chatterbox', 'cedar-flash');

-- 3. Enable cost policy with $30/month hard cap, $5 emergency reserve, $1/day, $15/provider/month
update public.coach_cost_policy
set enabled = true,
    monthly_microusd = 30000000,
    emergency_microusd = 5000000,
    daily_microusd = 1000000,
    provider_monthly_microusd = 15000000,
    global_concurrency = 4
where id = 1;

commit;
```

### Step B: Optional — Enable Vertex AI Grounded Web Research (`cedar-vertex-research`)

> Run only after confirming GCP project billing credits cover Vertex usage beyond the 5,000/month grounding free tier.

```sql
begin;

insert into public.coach_provider_rates (
  model_key, provider, model_id,
  input_per_million, output_per_million, per_second,
  source_url, revision, valid_until, enabled
)
values (
  'cedar-vertex-research', 'vertex', 'gemini-2.5-flash',
  300000, 2500000, 14000,
  'https://cloud.google.com/vertex-ai/generative-ai/pricing', 'vertex-global-2026-12-02',
  now() + interval '90 days', true
)
on conflict (model_key) do update set
  provider = excluded.provider,
  model_id = excluded.model_id,
  input_per_million = excluded.input_per_million,
  output_per_million = excluded.output_per_million,
  per_second = excluded.per_second,
  source_url = excluded.source_url,
  revision = excluded.revision,
  valid_until = excluded.valid_until,
  enabled = excluded.enabled;

commit;
```

### Step C: Optional — Enable Chatterbox Turbo Expressive GPU Voice (`cedar-chatterbox`)

> `cedar-chatterbox-staging` (`https://cedar-chatterbox-staging-567370443508.us-central1.run.app`, private IAM proxy fronting Spot `nvidia-tesla-t4` VM `cedar-chatterbox-gpu` in `us-central1-a` with 12-min idle shutdown) is deployed and verified live (`2.832s` warm first-audio, `RTF=0.590`, `3,271 MiB / 15,360 MiB` VRAM). Note: cold wake after idle poweroff takes ~155–180s (so first request triggers VM boot and cleanly falls back to Kokoro/browser inside Vercel's `125s` timeout); enable only when ready for `master`/`ultra` expressive voice.

```sql
-- Verify COACH_VOICE_URL & COACH_PRIVATE_GPU_ENABLED=1 are set in Vercel before enabling this rate.
insert into public.coach_provider_rates (
  model_key, provider, model_id,
  input_per_million, output_per_million, per_second,
  source_url, revision, valid_until, enabled
)
values (
  'cedar-chatterbox', 'gcp', 'ResembleAI/chatterbox-turbo',
  0, 0, 300,
  'https://cloud.google.com/compute/gpus-pricing', '749d1c1a46eb10492095d68fbcf55691ccf137cd',
  now() + interval '30 days', true
)
on conflict (model_key) do update set
  provider = excluded.provider,
  model_id = excluded.model_id,
  per_second = excluded.per_second,
  revision = excluded.revision,
  valid_until = excluded.valid_until,
  enabled = true;
```

### Step D: Verification Queries & Rollback

```sql
-- Verify active configuration
select id, enabled, monthly_microusd, emergency_microusd, daily_microusd, provider_monthly_microusd, global_concurrency
from public.coach_cost_policy;

select model_key, provider, model_id, input_per_million, output_per_million, per_second, valid_until, enabled
from public.coach_provider_rates
order by model_key;

select model_key, provider, provider_model, min_tier, credit_cost, max_output_tokens, enabled
from public.coach_models
order by credit_cost;

-- Emergency kill-switch rollback (immediate fail-closed)
-- update public.coach_cost_policy set enabled = false where id = 1;
```
