#!/usr/bin/env bash
# Pull-based deploy for the VM (cv HANDOVER 3.5): run by a systemd timer on
# the VM itself, so no key or address of the VM ever leaves it. When
# origin/main has moved, fast-forward the checkout and rebuild the stack;
# refuse, loudly, whatever cannot be fast-forwarded (local edits, local
# commits, another branch): those are a person's, never overwritten.
#
#   cv/deploy/vm-generator/auto-deploy.sh      # DATA= as for compose
set -euo pipefail

repo=$(cd "$(dirname "$0")/../../.." && pwd)
compose="$repo/cv/deploy/vm-generator/compose.yaml"
# The last commit built and started, so a failed build is tried again.
state="$repo/.git/itsacv-deployed"
cd "$repo"

branch=$(git rev-parse --abbrev-ref HEAD)
if [ "$branch" != main ]; then
    echo "auto-deploy: $repo is on $branch, not main: not deploying" >&2
    exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "auto-deploy: $repo has local changes: not deploying" >&2
    exit 1
fi
git fetch --quiet origin main
# A commit origin/main lacks is a person's: never built, ahead or diverged.
if [ -n "$(git rev-list origin/main..HEAD)" ]; then
    echo "auto-deploy: main has commits origin/main does not: not deploying" >&2
    exit 1
fi
before=$(git rev-parse HEAD)
if ! git merge --ff-only --quiet origin/main; then
    echo "auto-deploy: cannot fast-forward to origin/main (see above): not deploying" >&2
    exit 1
fi

head=$(git rev-parse HEAD)
# What was pulled may change this very script: run the new one.
if [ "$head" != "$before" ]; then
    exec bash "$repo/cv/deploy/vm-generator/auto-deploy.sh"
fi
builder=itsaresume-capped
# Idle between two deploys; one that did not stop is stopped by a later run.
stop_builder() {
    if docker buildx stop "$builder" > /dev/null 2>&1; then rm -f "$state.builder"; else touch "$state.builder"; fi
}
if [ -f "$state.builder" ]; then stop_builder; fi
if [ "$(cat "$state" 2>/dev/null)" = "$head" ]; then
    exit 0
fi
# A version that built but never answered is set aside until a new commit.
broken="$state.broken"
if [ "$(cat "$broken" 2>/dev/null)" = "$head" ]; then
    echo "auto-deploy: $head did not answer once deployed: waiting for a new commit (or rm $broken)"
    exit 0
fi
# A rebuild restarts the generator and kills a CV being made: wait for an
# idle one ("busy": jobs running or queued). Unreachable: deploy anyway.
status=$(curl -fsS --max-time 5 "${ITSACV_STATUS_URL:-http://127.0.0.1:18790/api/status}" 2>/dev/null || true)
if printf '%s' "$status" | grep -Eq '"busy":[1-9]'; then
    echo "auto-deploy: $head waits: a CV is being generated"
    exit 0
fi
# A paid generation is cut by a restart too (premium/server.js).
if curl -fsS --max-time 5 http://127.0.0.1:18791/api/busy 2>/dev/null | grep -Eq '"busy":[1-9]'; then
    echo "auto-deploy: $head waits: a paid CV is being generated"
    exit 0
fi
# 2.44: a failed build waits before the next try, 5 minutes doubled at
# each failure of the same commit (6 hours at most); a new commit is built
# at once. The record: "<commit> <failures> <unix time of the last one>".
failed="$state.failed"
now=${ITSACV_NOW:-$(date +%s)}
read -r failed_head failures failed_at < "$failed" 2>/dev/null || true
if [ "${failed_head:-}" = "$head" ]; then
    wait=$((300 << (failures - 1)))
    [ "$wait" -gt 21600 ] && wait=21600
    if [ "$now" -lt $((failed_at + wait)) ]; then
        echo "auto-deploy: $head failed $failures time(s): next try in $((failed_at + wait - now)) s"
        exit 0
    fi
else
    failures=0
fi
# 2026-12-17: an uncapped build took the VM to a load of 23 on 2 cores, beside
# ITSaNAS, the cameras and SSH. compose caps the containers, not their build:
# it runs in a builder held to half a core, last in line, 2 GB. Without that
# builder nothing is built.
limits=cpu-quota=50000,cpu-period=100000,cpu-shares=64,memory=2g,memory-swap=2g
capped() {
    docker buildx inspect "$builder" > /dev/null 2>&1 ||
        docker buildx create --name "$builder" --driver docker-container --driver-opt "$limits" > /dev/null
}
# The images that serve now, kept to go back to: only when the last deploy
# answered ($state is written then alone) and nothing was tried since; an
# image a failed attempt built is never one of them.
images="itsaresume-router itsacv"
kept=1
for image in $images; do
    if [ ! -f "$state.tried" ] && docker image inspect "$image:vm" > /dev/null 2>&1; then docker tag "$image:vm" "$image:previous"; fi
    docker image inspect "$image:previous" > /dev/null 2>&1 || kept=0
done
touch "$state.tried"
back() {
    [ "$kept" -eq 1 ] || return 1
    for image in $images; do docker tag "$image:previous" "$image:vm"; done
    docker compose -f "$compose" up -d --no-build
}
# The router, the generator and the accounts' page, each on its own port: any
# HTTP answer from the last one, its pages being its own business.
answers() {
    curl -fsS --max-time 5 "${ITSACV_STATUS_URL:-http://127.0.0.1:18790/api/status}" > /dev/null 2>&1 &&
        curl -fsS --max-time 5 http://127.0.0.1:8789/healthz > /dev/null 2>&1 &&
        curl -sS --max-time 5 http://127.0.0.1:18791/ > /dev/null 2>&1
}
if ! { capped && BUILDX_BUILDER="$builder" docker compose -f "$compose" up -d --build; }; then
    stop_builder
    back || true
    echo "$head $((failures + 1)) $now" > "$failed"
    echo "auto-deploy: building $head failed (failure $((failures + 1)))" >&2
    exit 1
fi
rm -f "$failed"
# Five minutes to answer: the VM may be busy.
healthy=0
for _ in $(seq "${ITSACV_HEALTH_TRIES:-30}"); do
    if answers; then healthy=1; break; fi
    sleep "${ITSACV_HEALTH_WAIT:-10}"
done
if [ "$healthy" -eq 0 ]; then
    echo "$head" > "$broken"
    stop_builder
    if back; then
        rm -f "$state.tried"
        echo "auto-deploy: $head did not answer: back to the previous version" >&2
    else
        echo "auto-deploy: $head did not answer, and there is no previous version" >&2
    fi
    exit 1
fi
echo "$head" > "$state"
rm -f "$state.tried"
echo "auto-deploy: deployed $head"
# Its cache stays, bounded.
docker buildx prune --builder "$builder" -f --max-used-space 6gb > /dev/null 2>&1 || true
stop_builder
# The layers of replaced images (dangling) only fill the disk.
docker image prune -f > /dev/null || echo "auto-deploy: the image prune failed" >&2
