#!/usr/bin/env bash
set -euo pipefail
[[ "${1:-}" == --run-gpu ]] || { echo 'Usage: cedar-t4-proxy-benchmark.sh --run-gpu OUTPUT_DIRECTORY'; exit 2; }
out=$(realpath -m "${2:?Output directory required}")
umask 077
mkdir -p "$out"
project=joint-inspection-510310
vm=cedar-chatterbox-gpu
zone=us-central1-a
proxy=https://cedar-chatterbox-staging-567370443508.us-central1.run.app
instance(){ gcloud compute instances "$@" "$vm" --project="$project" --zone="$zone" --quiet; }
[[ "$(instance describe --format='value(status)')" == TERMINATED ]]
cleanup(){
  instance stop >"$out/shutdown.log" 2>&1 || true
  instance describe --format='value(status)' >>"$out/shutdown.log"
}
trap cleanup EXIT
token=$(gcloud auth print-identity-token)
request(){
  printf 'Authorization: Bearer %s\n' "$token" | curl -sS -H @- "$@"
}
started=$(date +%s)
request --fail --max-time 22 -X POST "$proxy/prepare" >"$out/prepare.json"
jq -e '.state=="starting_vm"' "$out/prepare.json" >/dev/null
for i in $(seq 1 45); do
  request --fail --max-time 10 "$proxy/health" >"$out/health.json"
  jq -c --arg checkedAt "$(date -u +%FT%TZ)" '.+{checkedAt:$checkedAt}' "$out/health.json" >>"$out/readiness.ndjson"
  if jq -e '.ready and .state=="ready"' "$out/health.json" >/dev/null; then break; fi
  if jq -e '(.state=="stopped" or .state=="stopping" or .reason=="worker_authentication" or .reason=="worker_preload_failed")' "$out/health.json" >/dev/null; then exit 3; fi
  sleep 4
done
jq -e '.ready and .state=="ready"' "$out/health.json" >/dev/null
echo "Elapsed through model readiness: $(( $(date +%s) - started )) seconds"
for sample in neutral laugh chuckle sigh gasp; do
  (( $(date +%s) - started < 360 )) || exit 4
  python3 - "$sample" <<'PY' >"$out/$sample-request.json"
import sys, hashlib, json, uuid
cue=sys.argv[1]
text=("" if cue=="neutral" else "["+cue+"] ")+"Cedar AI here. The knight fork attacks both the king and the queen."
print(json.dumps({"text":text,"request_id":str(uuid.uuid4()),"text_sha256":hashlib.sha256(text.encode()).hexdigest()}))
PY
  request --fail --max-time 25 -H 'Content-Type: application/json' --data-binary @"$out/$sample-request.json" \
    -o "$out/$sample.ndjson" -w "$sample HTTP %{http_code} first_byte=%{time_starttransfer}s total=%{time_total}s\n" "$proxy/synthesize"
  jq -s -e 'any(.[]; .type=="audio") and (last.type=="done")' "$out/$sample.ndjson" >/dev/null
done
