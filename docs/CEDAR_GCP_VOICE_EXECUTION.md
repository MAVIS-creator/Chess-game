# Cedar Chess — GCP and voice-model execution guide for Codex Web

**Checked:** 30 November 2026 against Cedar Chess PR #17 and official Google Cloud/Chatterbox documentation. This is an execution guide, NOT proof of any authenticated GCP session, successful model download, GPU benchmark, or completed deployment. No billable deployment is authorized merely by reading this file.

## 0. Identify the correct systems before creating anything

- GitHub repository: **MAVIS-creator/Chess-game**
- Branch to work from: **feature/cedar-coach-classroom**, existing **draft PR #17**.
- Existing chess server is the public HTTP endpoint **https://chatgpt-stockfish-567370443508.us-central1.run.app** in **us-central1**. Its numeric Google Cloud project number in the URL is **567370443508**, NOT a verified PROJECT_ID string. Do NOT infer an arbitrary project ID from this number.
- Existing Vercel API route **api/engine.js** already forwards Stockfish 19 evaluation requests to that server when configured, using CHESS_MCP_URL and MCP_AUTH_TOKEN. A browser Stockfish 19 WASM fallback also exists. Reuse them; no new expensive Stockfish GPU deployment.
- The **Supabase** project is **krhayreuszwjdvwwwbmf**, region **eu-west-1**. Its region is NOT the GCP project ID. This database already has the plans, credit ledger and model registry.
- **Vercel** hosts the TypeScript site and authenticated Coach Arena APIs. The repository does NOT contain a deployed Chatterbox voice server. Chatterbox deployment is new, distinct from the existing Stockfish backend.
- You are operating in **Codex Web**; a new cloud environment might not contain any gcloud credentials, even when the owner has authenticated elsewhere.

Stop if you cannot verify the intended GCP project/permissions. Do not switch projects until identity and owner authorization are established.

## 1. First run repository checks (no paid calls)

~~~bash
pwd
git status --short
git remote -v
git branch -a
git fetch origin
git checkout feature/cedar-coach-classroom || git checkout -b feature/cedar-coach-classroom origin/feature/cedar-coach-classroom
node --version
npm ci
npm run build
~~~

If Codex Web has a pre-selected PR checkout or temporary task branch, do not clobber it: compare HEAD with origin/feature/cedar-coach-classroom and preserve changes. Record the exact starting commit. The normal build already runs chess tests, contrast checks, TypeScript and Vite; do not waste time running identical suites repeatedly without changes.

## 2. Detect, install and authenticate gcloud CLI without relying on the owner's browser session

Start with:

~~~bash
command -v gcloud || true
gcloud --version 2>/dev/null || true
gcloud auth list --filter="status:ACTIVE" --format="table(account,status)" 2>/dev/null || true
gcloud config get-value project 2>/dev/null || true
~~~

If gcloud is missing and the Codex container is Debian/Ubuntu with sudo rights, install the OFFICIAL package (do not run unsigned third-party installers):

~~~bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg |
  sudo gpg --dearmor --yes -o /usr/share/keyrings/cloud.google.gpg
echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" |
  sudo tee /etc/apt/sources.list.d/google-cloud-sdk.list >/dev/null
sudo apt-get update
sudo apt-get install -y google-cloud-cli
gcloud --version
~~~

If the environment lacks sudo, use the official user-local Google Cloud SDK tarball instructions at https://docs.cloud.google.com/sdk/docs/install-sdk/ (pick the correct architecture) or run the GCP-only preflight in **Google Cloud Shell** where gcloud is already installed. Never silently replace the developer's system packages.

**Authentication gates:**
1. If a current account exists, run the read-only preflight below.
2. If not, first check whether Codex has an approved workload identity federation configuration. Use that **without private service-account key files** (for example, gcloud auth login --cred-file=/path/to/approved-WIF-config.json after the owner makes it available). Authenticate only to an authorized identity.
3. A normal human interactive option is gcloud auth login --no-launch-browser. Since Codex Web may not complete its callback, **pause GCP deployment and ask for a secure owner-provided auth route** rather than claiming to be signed in. Do not paste OAuth codes, access tokens, API keys, private-key JSON, or the output of any credentials into Codex logs, chat or a GitHub commit.
4. If using Cloud Shell, execute the GCP steps THERE under the owner's signed-in account, while Codex Web completes the code and Dockerfiles in the repo. Report that GCP was not authenticated in Codex Web.
5. gcloud auth application-default login is separate from gcloud auth login and is needed only for local Google SDK code requiring ADC, not for normal CLI listings. Avoid issuing it needlessly.

~~~bash
bash scripts/cedar-gcp-preflight.sh
gcloud projects list --format="table(projectId,projectNumber,name)"
~~~

Confirm that the chosen **GCP_PROJECT_ID** has the intended project number, or explicitly confirm a separate owner-approved voice project. Read-only checks:

~~~bash
export CEDAR_GCP_PROJECT_ID="<OWNER_VERIFIED_GCP_PROJECT_ID>"
gcloud projects describe "$CEDAR_GCP_PROJECT_ID" --format="table(projectId,projectNumber)"
gcloud run services list --project "$CEDAR_GCP_PROJECT_ID" --region us-central1 \
  --format="table(metadata.name,status.url)"
gcloud run services describe chatgpt-stockfish --project "$CEDAR_GCP_PROJECT_ID" \
  --region us-central1 --format="yaml(metadata.name,status.url,spec.template)" || true
~~~

The service's actual name may differ: if the describe call fails, list and inspect existing services rather than renaming/redeploying. Check billing, enabled APIs, remaining trial credits, Cloud Run and GPU quotas in the owner's Console. Read-only calls are preferred until a spending envelope is confirmed.

Official references:
- https://docs.cloud.google.com/sdk/docs/install-sdk/
- https://docs.cloud.google.com/sdk/docs/authenticate
- https://docs.cloud.google.com/docs/get-started/authentication
- https://docs.cloud.google.com/run/docs/configuring/services/gpu

## 3. The exact selected models and what must actually be downloaded

**Chess truth (ALREADY INTEGRATED):**
- Stockfish 19 (hosted CPU Cloud Run + browser WASM fallback, pinned stockfish@19.0.1 for the browser).
- Syzygy tablebases only where the existing endpoint can return an exact supported endgame. Do not promise arbitrary 7-piece coverage without verifying the backend's tablebase files and response.

**Conversation (API HOSTED — DO NOT SELF-HOST A 20B/120B LLM ON GCP):**
- Cedar Lite: Groq API model **openai/gpt-oss-20b** (registered in Supabase as **cedar-lite**). The model is served by Groq, not by Cedar Cloud Run. Config COACH_GROQ_MODEL or the server-owned database entry selects the provider's exact model ID. Never download GPT-OSS into GCP simply because it is the Lite model.
- Advanced (disabled until tested): Gemini **gemini-2.5-flash** as cedar-flash; optional OpenRouter **openai/gpt-4.1-mini** as cedar-deep.
- Master (disabled): OpenRouter **openai/gpt-4.1** as cedar-master. Confirm each provider still offers that exact ID at deployment, benchmark token costs, and do not silently substitute models.
- Groq **Whisper Large V3 Turbo** (whisper-large-v3-turbo) is a potential enhanced speech-to-text provider, NOT an unlimited free service. In Lite, keep browser speech recognition where supported.
- The owner previously considered a Groq Orpheus speech API, but **this is not the selected GCP model**; it must not replace Chatterbox by default.

**Expressive neural speech to TEST on GCP:**
- Primary voice candidate: **ResembleAI/chatterbox-turbo**, **Chatterbox-Turbo 350M**, English, paralinguistic [laugh]/[chuckle] generation. This is the name Codex must benchmark/download on a private voice experiment.
- Lightweight candidate: **hexgrad/Kokoro-82M**; if licensing, quality, or performance are not right, remain on browser speech synthesis. The original user goal is a warm expressive **female** voice, not a male voice or a robot reading the words "haha".
- Chatterbox's upstream repository states that the open-source research project is no longer maintained as of August 2026. Check MIT license, security, runtime dependencies and the exact Hugging Face model card before relying on it for paid production. These are candidates, not proven Cedar deployments.
- Do NOT voice-clone any person without rights and consent. Chatterbox-Turbo example inference uses an owner-supplied authorized voice reference clip. Codex must not download a random person's voice or imply that a licensed female voice already exists.

**Official Chatterbox source:** https://github.com/resemble-ai/chatterbox and https://huggingface.co/ResembleAI/chatterbox-turbo

The verified minimal Python inference shape, to put behind a private server with input limits and request authentication:

~~~python
# Python 3.11, after installing the validated/pinned chatterbox-tts dependencies
import torchaudio as ta
from chatterbox.tts_turbo import ChatterboxTurboTTS

model = ChatterboxTurboTTS.from_pretrained(device="cuda")
# AUDIO_REFERENCE_FILE must be an authorized female reference clip supplied by owner.
wav = model.generate(
    "Well spotted! [chuckle] Before we take the rook, what is Black threatening?",
    audio_prompt_path="AUDIO_REFERENCE_FILE.wav",
)
ta.save("voice-smoke-test.wav", wav, model.sr)
~~~

This example is NOT itself a complete web API, does not guarantee real-time audio streaming or instant startup, and does not identify a legitimate reference clip. Codex must implement authenticated streaming/interrupt/cancellation logic and benchmark real latency before advertising full-duplex voice.

### GCP model download pattern

Prepare a Dockerfile/service folder under **deploy/cedar-voice/** with a pinned Python 3.11-compatible CUDA/PyTorch base image and the validated chatterbox-tts dependencies. Provide LICENSE/NOTICE and a model license review. Download weights to the BUILD image or an approved private GCS model artifact, rather than redownloading on every cold start. The upstream model loader may require a local Hugging Face cache; the image should configure HF_HOME and contain only license-cleared models.

A standalone download command for testing when approved network/storage are available (pin an inspected Hugging Face commit SHA in the real Dockerfile):

~~~bash
python3 -m pip install --upgrade huggingface_hub
python3 - <<'PY'
from huggingface_hub import snapshot_download
folder=snapshot_download(repo_id="ResembleAI/chatterbox-turbo",local_dir="./models/chatterbox-turbo")
print("Downloaded to:",folder)
PY
~~~

Do not push model weights into the Cedar GitHub repository, Vercel deployment or public web assets. Don't load 350M TTS in Vercel functions. GCP is for the TTS inference service; Stockfish and the chat LLM remain separate.

## 4. GCP GPU design and OPTIONAL staging command (only after owner cost approval)

Prefer **Cloud Run with scale-to-zero** for a limited TTS experiment. **No always-on GPU**. The L4 minimum is **4 vCPU + 16 GiB** (a real additional compute cost). Select an L4-supported region only after confirming quotas and latency. Suggested staging settings: min instances 0, max instances 1, concurrency 1 until measured, a tight request timeout, no public access and no traffic to production. Benchmark startup + model load, p50/p95 end-to-end latency, VRAM, total GPU-seconds, full request cancellation and load.

The commands below are a deployment **template**. Codex should implement the Dockerfile/HTTP service and tests first; only execute after the user explicitly approves a paid test budget and secure GCP access is confirmed. Existing Stockfish must not be replaced.

~~~bash
export PROJECT_ID="<VERIFIED_OWNER_APPROVED_GCP_PROJECT_ID>"
export REGION="us-central1"
export IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/cedar-ai/cedar-voice:staging"
# Requires: enabled Artifact Registry / Cloud Build / Cloud Run APIs, existing
# cedar-ai Docker repository, permitted IAM/quotas, and an approved cost envelope.
# From the repository root, AFTER Codex builds deploy/cedar-voice:
# gcloud builds submit deploy/cedar-voice --project "$PROJECT_ID" --tag "$IMAGE"

# Paid deploy is OFF by default. Review command, billing and permissions first:
# gcloud run deploy cedar-coach-voice-staging \
#   --project "$PROJECT_ID" --region "$REGION" --image "$IMAGE" \
#   --gpu 1 --gpu-type nvidia-l4 --no-gpu-zonal-redundancy \
#   --cpu 4 --memory 16Gi \
#   --min-instances 0 --max-instances 1 --concurrency 1 \
#   --timeout 120 --no-allow-unauthenticated --no-traffic
~~~

**Why --no-traffic:** make a private candidate revision without routing live student traffic. This is not a hard spending cap: builds, warmup/latency tests, logs and artifact storage may still bill. After tests, if no budget approval for production, leave the feature off; delete/scale-down test resources with owner approval.

**Secure invoke:** Cloud Run service should require authenticated requests. Use IAM Cloud Run Invoker permissions for a trusted backend service account and Google-signed OIDC identity tokens (audience = service URL), or a narrowly scoped verified server-to-server gateway. Current Vercel authentication is based on Supabase bearer tokens; those are NOT interchangeable with Cloud Run IAM tokens. Design and test the bridge safely. Never make the TTS endpoint public to simplify an incomplete demo.

## 5. Live session and streaming acceptance criteria

- One user-initiated Start Live Talk / End Live Talk control, separate from normal text chat.
- STT -> grounded chess coach turn -> expressive TTS. Browser recognizer can remain cheap Lite fallback.
- Playback should stream or chunk when safe; microphone should not transcribe its own coach audio. User can stop playback, and a new prompt aborts previous speech generation.
- Track actual voice seconds at the server. Reserve credits or voice allowance before each provider call; settle measured use after completion or refund on failure/cancel. Do not charge for failed synthesis or reuse a stale reservation. Prevent concurrent tabs from exceeding allowances.
- For a voice sample with [laugh], the sound must be actual audio laughter if the model produces it, not reading characters aloud. Test this without guaranteeing every clip.
- Route Lite to browser voice; Advanced/Master to enhanced TTS only after voice provider approval, plan entitlement, measured wallet credits and global budget availability.
- Do not claim unlimited/free voice. Never stream raw audio through a public unauthenticated URL.
- Do not store raw user audio or voice-identity reference clips by default. Use written permission and retention controls for any server-held audio.

## 6. Cost gate — $30/month is a goal, not a guaranteed price

On the official example Tier-1 Cloud Run instance price table: NVIDIA L4 non-zonal GPU = **$0.0001867 per second**; example active 4 vCPU = **$0.000018 per vCPU-second** and 16 GiB = **$0.000002 per GiB-second**. Illustratively a continuously billable L4 + 4 vCPU + 16 GiB is about **$1.05/hour** before logging, network, other AI calls and storage; exact region, credits, free allowances and pricing model change the result. An always-on GPU would far exceed $30/month. Consult https://cloud.google.com/run/pricing and calculate in the actual project.

**Initial owner target:** aim to stay within approximately USD $30 per calendar month **across Cedar's incremental AI/GPU services**, not just TTS. However the existing Stockfish, Vercel, Supabase and other paid costs must also be included in a true all-in site budget. Before GPU deployment, produce:
- Estimated blended per-chat model and STT cost
- Actual seconds of warmup and GPU active time per spoken minute
- AI token cost for 8/50/100 daily messages per tier (and the proposed larger limits separately)
- Peak simultaneous sessions, queue wait time and cache hit rate
- Expected monthly costs at 10, 50, 200 and 300 active users, with conservative/surplus scenarios
- The amount reserved for Stockfish, database, network and Bachs fees

Set spend **alerts** at e.g. 50%, 75%, 90%, 100% of the owner-approved monthly budget, but note **Google Cloud budget alerts are not automatic hard stops**. Add an APPLICATION kill-switch and tracked cost ceilings so paid requests fail closed before real money is consumed. Do not mislabel the existing "50 daily/750 monthly" limits as dollars: those are request counts, not USD.

## 7. Sources (verify when executing)

- gcloud installation: https://docs.cloud.google.com/sdk/docs/install-sdk/
- gcloud authentication and ADC: https://docs.cloud.google.com/sdk/docs/authenticate
- Cloud Run GPU minimums/regions: https://docs.cloud.google.com/run/docs/configuring/services/gpu
- Google service-to-service IAM: https://docs.cloud.google.com/run/docs/authenticating/service-to-service
- Cloud Run rates: https://cloud.google.com/run/pricing
- Cloud Billing budgets: https://docs.cloud.google.com/billing/docs/how-to/budgets
- Chatterbox source: https://github.com/resemble-ai/chatterbox
- Chatterbox-Turbo model: https://huggingface.co/ResembleAI/chatterbox-turbo
- Kokoro model: https://huggingface.co/hexgrad/Kokoro-82M
- Groq Whisper Turbo: https://console.groq.com/docs/model/whisper-large-v3-turbo
