#!/usr/bin/env bash
# Bring this VM to the latest main. The new gateway starts beside the old one,
# so the arcade keeps serving. A failed build or health check changes nothing.
# Usage: bash deploy/update.sh [--force]
set -euo pipefail
cd "$(dirname "$0")/.."

say() { echo "cinco: $*"; }
die() { say "$*" >&2; exit 1; }
containers() { docker compose ps "$@" -q gateway; }
# Ask a container directly which release it is serving.
serving() {
  docker exec "$1" node -e 'fetch("http://127.0.0.1:3000/health",{signal:AbortSignal.timeout(3000)}).then(r=>r.json()).then(h=>{if(!h.ok)process.exit(1);console.log(h.release||"unknown")}).catch(()=>process.exit(1))' 2>/dev/null
}
images=(cincoslop-game cincoslop-controller)
restore_images() {
  for image in "${images[@]}"; do
    docker tag "$image:previous" "$image:local" 2>/dev/null || true
  done
}
fail() {
  restore_images
  echo "$RELEASE" >.git/cinco-failed
  die "$* The previous release is still serving. Retrying in an hour, or run with --force."
}

main() {
  exec 9>.git/cinco-update.lock
  flock -n 9 || { say "An update is already running."; exit 0; }
  [ "$(git branch --show-current)" = main ] || die "Check out main first."
  git fetch --quiet origin main
  git merge --quiet --ff-only FETCH_HEAD || die "Local changes block the update."
  RELEASE=$(bash deploy/release-id.sh HEAD)
  export RELEASE

  if [ -z "$(containers)" ]; then
    die "The gateway is not running. Start it with: docker compose up -d --build"
  fi
  # An interrupted update can leave two gateways. Keep the newest healthy one.
  local old="" id
  for id in $(docker inspect -f '{{.Created}} {{.Id}}' $(containers) | sort -r | cut -d' ' -f2); do
    if [ -z "$old" ] && serving "$id" >/dev/null; then old=$id; fi
  done
  [ -n "$old" ] || die "No healthy gateway to update from. Check docker compose logs gateway."
  for id in $(containers -a); do
    [ "$id" = "$old" ] || docker rm -f "$id" >/dev/null
  done

  local current
  current=$(serving "$old")
  if [ "${1:-}" != --force ]; then
    [ "$current" != "$RELEASE" ] || exit 0
    if [ "$(cat .git/cinco-failed 2>/dev/null)" = "$RELEASE" ] &&
      [ -n "$(find .git/cinco-failed -mmin -60)" ]; then
      exit 0
    fi
  fi

  say "Updating $current to $RELEASE ($(git rev-parse --short HEAD))"
  for image in "${images[@]}"; do
    docker tag "$image:local" "$image:previous" 2>/dev/null || true
  done
  # The image build runs the typecheck and tests.
  docker compose build --quiet gateway controller || fail "Build failed."

  docker compose up -d --no-deps --no-recreate --scale gateway=2 gateway ||
    say "Compose could not start the new gateway."
  local new="" ready=""
  for id in $(containers -a); do [ "$id" = "$old" ] || new=$id; done
  for _ in $(seq 60); do
    [ -n "$new" ] || break
    if [ "$(serving "$new")" = "$RELEASE" ]; then ready=1; break; fi
    sleep 1
  done
  if [ -z "$ready" ]; then
    if [ -n "$new" ]; then
      docker logs --tail=30 "$new" || true
      docker rm -f "$new" >/dev/null
    fi
    fail "The new gateway never became healthy."
  fi

  # The old gateway stops taking connections now and lets rounds finish. A
  # release without a drain handler would ignore the signal, so do not wait.
  local grace=620
  [ "$current" != unknown ] || grace=5
  docker stop -t "$grace" "$old" >/dev/null &
  local draining=$!
  docker compose up -d --no-deps controller tunnel
  rm -f .git/cinco-failed
  say "Now serving $RELEASE. Waiting for old rounds to finish."
  wait "$draining"
  docker rm "$old" >/dev/null
  docker image prune -f --filter label=dev.kleveland.cinco=image >/dev/null
  docker builder prune -f --filter until=168h >/dev/null
  say "Update complete."
}
main "$@"
exit
