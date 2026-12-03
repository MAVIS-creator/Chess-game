#!/usr/bin/env bash
# Connect to the existing running Cedar GPU without using the host's SSH includes.
set -euo pipefail

project=joint-inspection-510310
zone=us-central1-a
instance=cedar-chatterbox-gpu
if [[ "$(gcloud compute instances describe "$instance" --project="$project" --zone="$zone" --format='value(status)')" != RUNNING ]]; then
  echo "The Cedar GPU must be running for guest inspection." >&2
  exit 1
fi

# Retain host-key verification between runs. Never place the ephemeral key in Git.
state="${CEDAR_SSH_STATE_DIR:-/tmp/cedar-t4-ssh-${UID}}"
umask 077
install -d -m 700 "$state"
key_dir=$(mktemp -d "$state/session.XXXXXXXX")
trap 'rm -f "$key_dir/key" "$key_dir/key.pub"; rmdir "$key_dir"' EXIT
ssh-keygen -q -t ed25519 -N '' -f "$key_dir/key"
gcloud compute ssh "$instance" --project="$project" --zone="$zone"   --tunnel-through-iap --ssh-key-file="$key_dir/key" --ssh-key-expire-after=10m   --ssh-flag='-F /dev/null' --ssh-flag="-o UserKnownHostsFile=$state/known_hosts"   --ssh-flag='-o StrictHostKeyChecking=accept-new' "$@"
