#!/usr/bin/env bash
set -euo pipefail

image=${1:-loopback:local}
id=$(docker run --detach --publish 127.0.0.1::8080 "$image")
trap 'docker stop --time 2 "$id" >/dev/null && docker rm "$id" >/dev/null' EXIT
base="http://$(docker port "$id" 8080/tcp)"
for attempt in {1..15}; do
  if page=$(curl --fail --silent --max-time 3 "$base/"); then break; fi
  if ! docker inspect --format '{{.State.Running}}' "$id" | grep -qx true || [ "$attempt" = 15 ]; then
    docker logs "$id"
    exit 1
  fi
  sleep 1
done
grep -q 'id="root"' <<< "$page"
curl --fail --silent --show-error "$base/api/health" | node -e '
const status = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
if (!status.ok || status.liveConfigured || status.email) process.exit(1)'
curl --fail --silent --show-error "$base/mc-wrapup.wav" --output /dev/null
echo "Container serves the replay and audio with live mode and mail disabled."
