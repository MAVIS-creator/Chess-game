#!/usr/bin/env bash
# Cedar Chess — read-only Google Cloud preflight for Codex Web/Cloud Shell.
# Does not deploy, enable APIs, change billing, or read/download model weights.
set -euo pipefail
EXPECTED_STOCKFISH_PROJECT_NUMBER="567370443508"
STOCKFISH_REGION="${CEDAR_STOCKFISH_REGION:-us-central1}"
VOICE_REGION="${CEDAR_VOICE_REGION:-us-central1}"

echo "== Cedar GCP read-only preflight =="
if ! command -v gcloud >/dev/null 2>&1; then
  echo "BLOCKED: gcloud CLI is not installed. See docs/CEDAR_CODEX_HANDOFF.md (Cloud setup)."
  exit 2
fi
gcloud --version | head -n 2
ACTIVE="$(gcloud auth list --filter='status:ACTIVE' --format='value(account)' 2>/dev/null || true)"
if [ -z "$ACTIVE" ]; then
  echo "BLOCKED: No active gcloud account in this environment."
  echo "For Codex Web, use an authorized workload identity credential, or run preflight in Cloud Shell."
  echo "Never paste an access token or a service-account private key into a PR or agent log."
  exit 3
fi
echo "Authenticated principal: $ACTIVE"
PROJECT_ID="${CEDAR_GCP_PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" = "(unset)" ]; then
  echo "BLOCKED: Project unspecified. Set CEDAR_GCP_PROJECT_ID after verifying its numeric project number."
  exit 4
fi
echo "Selected project: $PROJECT_ID"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)' 2>/dev/null || true)"
if [ -z "$PROJECT_NUMBER" ]; then
  echo "BLOCKED: Cannot describe project (IAM/project mismatch)."
  exit 5
fi
echo "Selected numeric project number: $PROJECT_NUMBER"
if [ "$PROJECT_NUMBER" != "$EXPECTED_STOCKFISH_PROJECT_NUMBER" ]; then
  echo "ATTENTION: This is not the known Stockfish project number ($EXPECTED_STOCKFISH_PROJECT_NUMBER)."
  echo "Do not modify Stockfish; inspect the intended GCP project/voice environment with the owner."
else
  echo "Existing Stockfish project identity matches the documented service URL."
fi
echo
echo "== Cloud Run services in $STOCKFISH_REGION (READ ONLY) =="
gcloud run services list --project "$PROJECT_ID" --region "$STOCKFISH_REGION" \
  --format='table(metadata.name,status.url)' || true
if [ "$VOICE_REGION" != "$STOCKFISH_REGION" ]; then
  echo
  echo "== Cloud Run services in $VOICE_REGION (READ ONLY) =="
  gcloud run services list --project "$PROJECT_ID" --region "$VOICE_REGION" \
    --format='table(metadata.name,status.url)' || true
fi
echo
echo "== Account / quota / billing checks requiring owner review =="
echo "Check Cloud Billing spending, existing budgets and GPU quota separately in the console."
echo "This script deliberately does not turn on billing, APIs, GPUs, or services."
