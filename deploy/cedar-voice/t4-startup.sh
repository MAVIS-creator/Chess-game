#!/usr/bin/env bash
set -euo pipefail
trap 'logger -t cedar-t4 "Worker startup failed"; /usr/sbin/poweroff' ERR
# Arm this before pulling the image or touching Docker. Restarting the worker
# does not extend the deadline. The application reserves ten minutes.
if ! systemctl is-active --quiet cedar-t4-hard-stop.timer; then
  systemd-run --quiet --unit=cedar-t4-hard-stop --on-active=8m /usr/sbin/poweroff
fi
metadata=http://metadata.google.internal/computeMetadata/v1
get_metadata(){ curl -fsS --max-time 8 -H 'Metadata-Flavor: Google' "$metadata/$1"; }
image=$(get_metadata instance/attributes/cedar-chatterbox-image)
[[ "$image" =~ ^us-central1-docker\.pkg\.dev/joint-inspection-510310/cloud-run-source-deploy/cedar-chatterbox-turbo@sha256:[0-9a-f]{64}$ ]]
ip=$(get_metadata instance/network-interfaces/0/ip)
[[ "$ip" =~ ^10\.[0-9.]+$ ]]
systemctl start docker
if ! docker image inspect "$image" >/dev/null 2>&1; then
  config=$(mktemp -d)
  trap 'rm -rf "$config"' EXIT
  get_metadata instance/service-accounts/default/token |
    python3 -c 'import json,sys;print(json.load(sys.stdin)["access_token"])' |
    docker --config "$config" login --username oauth2accesstoken --password-stdin us-central1-docker.pkg.dev >/dev/null
  timeout 240 docker --config "$config" pull "$image"
fi
docker rm -f cedar-chatterbox >/dev/null 2>&1 || true
docker run -d --name cedar-chatterbox --gpus all --restart on-failure:2 \
  -p "$ip:8080:8080" \
  -e CEDAR_VOICE_AUDIENCE=https://cedar-chatterbox-staging-567370443508.us-central1.run.app \
  -e CEDAR_VOICE_CALLER=cedar-chatterbox-proxy@joint-inspection-510310.iam.gserviceaccount.com \
  "$image"
cat >/usr/local/bin/cedar-idle-watchdog.sh <<'WATCHDOG'
#!/usr/bin/env bash
set -euo pipefail
uptime=$(awk '{print int($1)}' /proc/uptime)
if (( uptime < 360 )); then exit 0; fi
if ! docker logs --since 3m cedar-chatterbox 2>&1 | grep 'POST /synthesize' >/dev/null; then
  logger -t cedar-t4 'GPU idle deadline reached'
  /usr/sbin/poweroff
fi
WATCHDOG
chmod 0755 /usr/local/bin/cedar-idle-watchdog.sh
printf '* * * * * root /usr/local/bin/cedar-idle-watchdog.sh\n' >/etc/cron.d/cedar-idle-watchdog
chmod 0644 /etc/cron.d/cedar-idle-watchdog
