#!/usr/bin/env bash
set -euo pipefail
TACO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$TACO_ROOT"
npm test
npm run build
export GIT_SHA="$(git rev-parse HEAD)"
export SOURCE_DIFF_SHA256="$(git diff HEAD --binary | shasum -a 256 | cut -d ' ' -f 1)"
mkdir -p docker/reports
# Optional service names select a reproducible subset; all 26 are the default.
if [[ $# -gt 0 ]]; then
  services=("$@")
else
  services=($(node -e 'const x=require("./docker/libraries.json");console.log([...x.node,...x.native].join(" "))'))
fi
export CONTAINERS="$(printf '%s:8080,' "${services[@]}")"
CONTAINERS="${CONTAINERS%,}"
cd docker
trap 'docker compose down --remove-orphans >/dev/null 2>&1 || true' EXIT
# Shared Node image serves one isolated library per container.
docker compose build test-runner
for service in "${services[@]}"; do
  if [[ "$service" == node-* ]]; then docker compose build node-nachos; break; fi
done
for service in "${services[@]}"; do
  if [[ "$service" != node-* ]]; then docker compose build "$service"; fi
done
docker compose up -d --wait --wait-timeout 120 "${services[@]}"
docker inspect $(docker compose ps -q) --format '{{json .}}' > reports/runtime-containers.jsonl
docker image inspect $(docker compose images -q | sort -u) > reports/runtime-images.json
# Match the owner of the bind-mounted reports on Linux. With all capabilities
# dropped, container root cannot overwrite files owned by the checkout user.
# docker compose run propagates the runner's status, including unavailable adapters.
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" test-runner
