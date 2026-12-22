#!/usr/bin/env bash
# auto-deploy.sh against a real git repository (a bare "origin" and its
# clone, as on the VM) and a fake `docker` on PATH that records its calls.
#
#   bash cv/deploy/vm-generator/test-auto-deploy.sh

set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"

# The fake: records each call and the builder it was given. compose fails
# when $FAKE_DIR/docker-fails exists; the capped builder exists once created,
# and its creation fails when $FAKE_DIR/no-builder exists.
cat > "$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "$* [${BUILDX_BUILDER:-default}]" >> "$FAKE_DIR/docker-calls"
case "$1 ${2:-}" in
    "compose "*) [ ! -f "$FAKE_DIR/docker-fails" ] ;;
    "image inspect") [ ! -f "$FAKE_DIR/no-images" ] ;;
    "buildx stop") [ ! -f "$FAKE_DIR/stop-fails" ] || { rm "$FAKE_DIR/stop-fails"; exit 1; } ;;
    "buildx inspect") [ -f "$FAKE_DIR/builder" ] ;;
    "buildx create") [ ! -f "$FAKE_DIR/no-builder" ] && touch "$FAKE_DIR/builder" ;;
esac
FAKE
chmod +x "$work/bin/docker"
# The generator's status: $FAKE_DIR/status if it exists, else unreachable
# before a build and well after one; with $FAKE_DIR/broken, the last build
# never answers.
cat > "$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
if [ -f "$FAKE_DIR/broken" ] && grep -q "^compose.*--build" "$FAKE_DIR/docker-calls" 2>/dev/null; then exit 7; fi
case "$*" in *18791/api/busy*) [ -f "$FAKE_DIR/premium" ] && exec cat "$FAKE_DIR/premium"; exit 7 ;; esac
[ -f "$FAKE_DIR/status" ] && exec cat "$FAKE_DIR/status"
grep -q "^compose" "$FAKE_DIR/docker-calls" 2>/dev/null || exit 7
FAKE
export ITSACV_HEALTH_TRIES=2 ITSACV_HEALTH_WAIT=0
chmod +x "$work/bin/curl"
export FAKE_DIR=$work PATH="$work/bin:$PATH"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.org GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.org

# Output in cargo's shape so that scripts/sabotage.py can name a red case.
failures=0
case_ok=1
fail() { echo "  $1"; case_ok=0; }
report() {
    if [ "$case_ok" -eq 1 ]; then echo "test $1 ... ok"; else echo "test $1 ... FAILED"; failures=$((failures + 1)); fi
    case_ok=1
}

# A fresh origin with one commit, cloned as the VM's checkout; the script
# under test runs from the clone, as the timer would run it.
fresh() {
    rm -rf "$work/origin.git" "$work/seed" "$work/vm" "$work/docker-calls" "$work/docker-fails" "$work/status" "$work/builder" "$work/no-builder" "$work/broken" "$work/no-images" "$work/premium" "$work/stop-fails"
    git init -q --bare -b main "$work/origin.git"
    git clone -q "$work/origin.git" "$work/seed" 2>/dev/null
    mkdir -p "$work/seed/cv/deploy/vm-generator"
    cp "$here/auto-deploy.sh" "$work/seed/cv/deploy/vm-generator/"
    echo one > "$work/seed/file"
    echo kept > "$work/seed/config"
    git -C "$work/seed" add -A && git -C "$work/seed" commit -qm one && git -C "$work/seed" push -q origin main
    git clone -q "$work/origin.git" "$work/vm"
}
upstream() {
    echo "$1" > "$work/seed/file"
    git -C "$work/seed" commit -qam "$1" && git -C "$work/seed" push -q origin main
}
deploy() { bash "$work/vm/cv/deploy/vm-generator/auto-deploy.sh" >"$work/out" 2>&1; }
# Builds only: a prune after a deploy is counted apart (2.44).
calls() { cat "$work/docker-calls" 2>/dev/null | grep -c "^compose.*--build"; }

# 1. A new commit on origin/main: fast-forwarded, then built and started.
fresh; deploy; rm -f "$work/docker-calls"; upstream two
deploy || fail "a new commit did not deploy: $(cat "$work/out")"
[ "$(git -C "$work/vm" rev-parse HEAD)" = "$(git -C "$work/seed" rev-parse HEAD)" ] || fail "the checkout is not at origin/main"
grep -q -- "compose -f .*cv/deploy/vm-generator/compose.yaml up -d --build" "$work/docker-calls" 2>/dev/null \
    || fail "compose was not run: $(cat "$work/docker-calls" 2>/dev/null)"
report a_new_commit_is_pulled_and_deployed

# 2. Nothing new since the last deploy: docker is not called.
fresh; deploy; rm -f "$work/docker-calls"
deploy || fail "an up-to-date checkout is an error: $(cat "$work/out")"
[ "$(calls)" -eq 0 ] || fail "docker ran with nothing to deploy"
report nothing_new_deploys_nothing

# 3. A failed build is tried again, once its wait is over (2.44: five
# minutes after a first failure, not at every run of the timer).
export ITSACV_NOW=1000000
fresh; upstream two; touch "$work/docker-fails"
deploy && fail "a failed compose was reported as success"
rm -f "$work/docker-fails" "$work/docker-calls"
deploy || fail "a waiting retry is an error: $(cat "$work/out")"
[ "$(calls)" -eq 0 ] || fail "the failed build was retried at once"
ITSACV_NOW=1000301 deploy || fail "the retry failed: $(cat "$work/out")"
[ "$(calls)" -eq 1 ] || fail "the failed deploy was not retried after its wait"
report a_failed_build_is_retried

# 3b. Each failure doubles the wait (5, 10, 20 minutes... at most 6 hours).
fresh; upstream two; touch "$work/docker-fails"
ITSACV_NOW=1000000 deploy
ITSACV_NOW=1000301 deploy
rm -f "$work/docker-calls"
ITSACV_NOW=1000700 deploy
[ "$(calls)" -eq 0 ] || fail "the second wait was not doubled"
ITSACV_NOW=1000902 deploy
[ "$(calls)" -eq 1 ] || fail "the build was not retried after the doubled wait"
rm -f "$work/docker-fails"
report each_failure_doubles_the_wait

# 3c. A new commit after a failure is built at once: it may be the fix.
fresh; upstream two; touch "$work/docker-fails"
ITSACV_NOW=1000000 deploy
rm -f "$work/docker-fails" "$work/docker-calls"; upstream three
ITSACV_NOW=1000010 deploy || fail "the fix was not deployed: $(cat "$work/out")"
[ "$(calls)" -eq 1 ] || fail "a new commit waited behind an old failure"
report a_new_commit_is_built_despite_a_failure

# 3d. A deploy that succeeded prunes the dangling images (the disk filled
# with a failed build's layers, retried every 5 minutes); a failed one does not.
fresh; upstream two; touch "$work/docker-fails"
ITSACV_NOW=1000000 deploy
grep -q "image prune" "$work/docker-calls" && fail "a failed build pruned"
rm -f "$work/docker-fails" "$work/docker-calls"
ITSACV_NOW=1000301 deploy
grep -q -- "image prune -f" "$work/docker-calls" 2>/dev/null || fail "no prune after a deploy: $(cat "$work/docker-calls" 2>/dev/null)"
report a_deploy_prunes_dangling_images
unset ITSACV_NOW

# 4. Local changes on the VM, even in a file origin did not touch (git would
# fast-forward over it): refused, untouched, no docker.
fresh; deploy; rm -f "$work/docker-calls"; upstream two; echo mine > "$work/vm/config"
deploy && fail "a dirty checkout was deployed"
[ "$(cat "$work/vm/config")" = mine ] || fail "the local change was lost"
[ "$(calls)" -eq 0 ] || fail "docker ran on a dirty checkout"
report local_changes_stop_the_deploy

# 5. A local commit origin does not have: refused, never merged.
fresh; deploy; rm -f "$work/docker-calls"; upstream two
echo local > "$work/vm/other" && git -C "$work/vm" add other && git -C "$work/vm" commit -qm local
deploy && fail "a diverged checkout was deployed"
[ "$(calls)" -eq 0 ] || fail "docker ran on a diverged checkout"
report a_diverged_checkout_is_not_merged

# 5b. A local commit and nothing new upstream (redteam, 2026-10-05): a
# fast-forward to origin/main is then a no-op that succeeds; the unpushed
# commit must still not be built.
fresh; deploy; rm -f "$work/docker-calls"
echo local > "$work/vm/other" && git -C "$work/vm" add other && git -C "$work/vm" commit -qm local
deploy && fail "an unpushed local commit was deployed"
[ "$(calls)" -eq 0 ] || fail "docker ran on an unpushed commit"
report an_unpushed_commit_is_not_deployed

# 7. A CV being generated (redteam): a rebuild would kill it, so the deploy
# waits for an idle generator; an unreachable one is deployed anyway.
fresh; deploy; rm -f "$work/docker-calls"; upstream two
echo '{"profile":{},"busy":1}' > "$work/status"
deploy || fail "a busy generator is an error: $(cat "$work/out")"
[ "$(calls)" -eq 0 ] || fail "docker ran while a CV was being generated"
echo '{"profile":{},"busy":0}' > "$work/status"
deploy || fail "an idle generator did not deploy: $(cat "$work/out")"
[ "$(calls)" -eq 1 ] || fail "the deploy did not happen once idle"
report a_busy_generator_defers_the_deploy

# 8. 2026-12-17: the build itself starved the VM (load 23 on 2 cores, beside
# ITSaNAS, the cameras and SSH). It runs in a builder with its own limits.
fresh; deploy; rm -f "$work/docker-calls" "$work/builder"; upstream two
deploy || fail "the capped build failed: $(cat "$work/out")"
for limit in cpu-quota=50000 cpu-period=100000 cpu-shares=64 memory=2g memory-swap=2g; do
    grep "buildx create" "$work/docker-calls" | grep -q -- "--driver docker-container .*--driver-opt [^ ]*$limit" || fail "the builder has no $limit"
done
grep "compose" "$work/docker-calls" | grep -q "\[itsaresume-capped\]" || fail "the build left the capped builder: $(cat "$work/docker-calls")"
rm -f "$work/docker-calls"; upstream three; deploy
grep -q "buildx create" "$work/docker-calls" && fail "an existing builder was created again"
grep -q "buildx stop itsaresume-capped" "$work/docker-calls" || fail "the builder stays up between two deploys"
report the_build_is_capped

# 8b. No capped builder: nothing is built, and the failure waits like another.
fresh; upstream two; touch "$work/no-builder"
deploy && fail "a deploy without its builder was a success"
[ "$(calls)" -eq 0 ] || fail "built without limits"
deploy || fail "the wait is an error"
grep -q "next try in" "$work/out" || fail "retried at once: $(cat "$work/out")"
report no_capped_builder_no_build

# 9. A commit that changes this script deploys with the new script, not with
# the old one still in memory.
fresh; deploy; rm -f "$work/docker-calls"
sed -i 's/^set -euo pipefail$/set -euo pipefail; echo NEW-SCRIPT/' "$work/seed/cv/deploy/vm-generator/auto-deploy.sh"
upstream two
deploy || fail "the new script did not deploy: $(cat "$work/out")"
grep -q NEW-SCRIPT "$work/out" || fail "the old script built the new commit"
[ "$(calls)" -eq 1 ] || fail "$(calls) builds instead of one"
report a_new_script_takes_over

# 10. 2026-12-17: a version that builds but never answers is taken back: the
# images that served before run again, and that commit is not tried again.
fresh; deploy; rm -f "$work/docker-calls"; upstream two; touch "$work/broken"
deploy && fail "a version that never answers was a success"
for image in itsaresume-router itsacv; do
    grep -q "^tag $image:vm $image:previous" "$work/docker-calls" || fail "$image: the serving image was not kept"
    grep -q "^tag $image:previous $image:vm" "$work/docker-calls" || fail "$image: the previous image was not put back"
done
[ "$(grep -n "^tag itsacv:vm itsacv:previous" "$work/docker-calls" | cut -d: -f1)" -lt "$(grep -n -- "--build" "$work/docker-calls" | cut -d: -f1)" ] || fail "the image was kept after the build replaced it"
grep "^compose" "$work/docker-calls" | tail -1 | grep -q -- "up -d --no-build" || fail "the previous version was not started"
rm -f "$work/docker-calls"
deploy || fail "a commit set aside is an error: $(cat "$work/out")"
[ "$(calls)" -eq 0 ] || fail "the broken commit was built again"
grep -q "did not answer" "$work/out" || fail "nothing says why: $(cat "$work/out")"
rm -f "$work/broken"; upstream three
deploy || fail "the fix was not deployed: $(cat "$work/out")"
[ "$(calls)" -eq 1 ] || fail "the fix was not built"
report a_version_that_never_answers_is_taken_back

# 10b. Nothing served before (a first install): no version to go back to.
fresh; upstream two; touch "$work/broken" "$work/no-images"
deploy && fail "a first version that never answers was a success"
grep -q "^tag" "$work/docker-calls" && fail "tagged an image that does not exist"
grep -q -- "--no-build" "$work/docker-calls" && fail "went back to nothing"
report a_first_version_has_nothing_to_go_back_to

# 11. 2026-12-22 (red team): the version to go back to is one that answered,
# never the image a failed attempt has just built.
fresh; deploy; rm -f "$work/docker-calls"; upstream two; touch "$work/docker-fails"
ITSACV_NOW=1000000 deploy
grep -q "up -d --no-build" "$work/docker-calls" || fail "a failed start left the containers as they fell"
rm -f "$work/docker-fails" "$work/docker-calls"; touch "$work/broken"
ITSACV_NOW=1000301 deploy && fail "a silent version was a success"
grep -q "^tag itsacv:vm itsacv:previous" "$work/docker-calls" && fail "an unproven image became the one to go back to"
grep -q "^tag itsacv:previous itsacv:vm" "$work/docker-calls" || fail "the proven image was not put back"
report only_a_version_that_answered_is_gone_back_to

# 12. A paid generation runs: the deploy waits for it too.
fresh; deploy; rm -f "$work/docker-calls"; upstream two; echo '{"busy":1}' > "$work/premium"
deploy || fail "a busy accounts' page is an error"
[ "$(calls)" -eq 0 ] || fail "a paid generation was cut"
echo '{"busy":0}' > "$work/premium"; deploy
[ "$(calls)" -eq 1 ] || fail "not deployed once idle"
report a_paid_generation_defers_the_deploy

# 13. A builder that did not stop is stopped by the next run, nothing to deploy.
fresh; deploy; upstream two; touch "$work/stop-fails"; deploy; rm -f "$work/docker-calls"
deploy || fail "an idle run is an error"
grep -q "buildx stop itsaresume-capped" "$work/docker-calls" || fail "the builder stays up"
report a_builder_left_up_is_stopped_later

# 6. A checkout on another branch: refused.
fresh; deploy; rm -f "$work/docker-calls"; upstream two; git -C "$work/vm" checkout -qb elsewhere
deploy && fail "a checkout on another branch was deployed"
[ "$(calls)" -eq 0 ] || fail "docker ran on another branch"
report another_branch_is_not_deployed

[ "$failures" -eq 0 ] && echo "test result: ok" || { echo "test result: FAILED ($failures)"; exit 1; }
