#!/usr/bin/env bash
# Measures runs/<run-id>/app in a fresh VM and writes runs/<run-id>/metrics.json.
# The acceptance tests run on the Mac (Chromium cannot start in the VM; see harness/README.md).
#
#   harness/measure.sh <run-id>
#   ONLY_ACCEPTANCE=1 harness/measure.sh <run-id>   re-runs only the acceptance tests, with the
#     dist.tgz of the previous measurement (no VM; the rest of raw/measure/ is kept)
#
# Environment: POLL_SEC (30), PW_WORKERS (4), ONLY_ACCEPTANCE,
#   STRYKER_TIMEOUT_MS (Stryker's timeoutMS for the mutation testing; default 900000 = 15 min)
set -euo pipefail
source "$(dirname "$0")/lib.sh"

run_id=${1:-}
[ -n "$run_id" ] || die "usage: measure.sh <run-id>"
check_run_id "$run_id"
POLL_SEC=${POLL_SEC:-30}
ONLY_ACCEPTANCE=${ONLY_ACCEPTANCE:-}
# 15 minutes by default: with Stryker's default (5 s), mutants that make many tests wait for
# elements time out, and a timed-out mutant does not record which tests detected it.
STRYKER_TIMEOUT_MS=${STRYKER_TIMEOUT_MS:-900000}
[[ "$STRYKER_TIMEOUT_MS" =~ ^[0-9]+$ ]] || die "STRYKER_TIMEOUT_MS must be a number of milliseconds (got: $STRYKER_TIMEOUT_MS)"
# Without leading zeros, so that it is a JSON number in the Stryker config ("007" is not).
STRYKER_TIMEOUT_MS="$(printf '%s' "$STRYKER_TIMEOUT_MS" | sed 's/^0*\([0-9]\)/\1/')"
run_dir="$RUNS_DIR/$run_id"
[ -d "$run_dir/app" ] || die "$run_dir/app not found"
# The app was written in a VM; links in it could point at files on the Mac.
die_if_symlinks "$run_dir/app" "$run_dir/app"
# The subject version the run was given (its app/docs/spec.md), which picks the acceptance tests.
subject="$(node "$ROOT/harness/lib/subject.mjs" "$run_dir")" \
  || die "app/docs/spec.md of $run_id is neither version of the spec; cannot pick the acceptance tests"
test_dir="$(node "$ROOT/harness/lib/subject.mjs" --test-dir "$subject")"
log "subject $subject: acceptance tests in acceptance/${test_dir#./}"
raw="$run_dir/raw/measure"
timings="$raw/mac-timings.txt"
mark() { echo "$1 $2 $(date +%s)" >> "$timings"; }
keep_mac_awake
# The scripts and tests in use (recorded in metrics.json).
harness_commit="$(harness_commit_json)"
harness_dirty="$(harness_dirty_json)"

if [ "$ONLY_ACCEPTANCE" = 1 ]; then
  # No VM and no sbx command at all: reuse the build output of the previous measurement.
  [ -f "$raw/dist.tgz" ] || die "ONLY_ACCEPTANCE=1 needs $raw/dist.tgz from a previous measurement"
  log "ONLY_ACCEPTANCE=1: re-running only the acceptance tests with $raw/dist.tgz"
  rm -rf "$raw/acceptance.json" "$raw/acceptance.log" "$raw/acceptance-results" "$raw/acceptance-dist"
else
  vm="cov-lab-m-$run_id"
  guard_vm_name "$vm"

  # The vitest config that was handed to the run, to see whether its coverage settings changed.
  condition="$(jq -r '.condition // empty' "$run_dir/run.json" 2> /dev/null || true)"
  case "$condition" in
    2) delivered="$ROOT/conditions/2/vitest.config.ts" ;;
    3 | 4) delivered="$RUNS_DIR/$(jq -r .base_run_id "$run_dir/run.json")/app/vitest.config.ts" ;;
    *) delivered="$ROOT/scaffold/vitest.config.ts" ;;
  esac
  [ -f "$delivered" ] || die "delivered config not found: $delivered"

  work="$(mktemp -d)"
  cleanup() {
    vm_rm "$vm"
    rm -rf "$work"
  }
  trap cleanup EXIT

  rm -rf "$raw" && mkdir -p "$raw"

  # ---- tools for the VM ----
  mkdir -p "$work/tools/lib" "$work/tools/conditions3"
  cp "$ROOT"/harness/lib/*.mjs "$work/tools/lib/"
  cp "$ROOT/harness/vm/measure-in-vm.sh" "$work/tools/"
  cp "$ROOT/conditions/3/eslint.tests.config.js" "$work/tools/conditions3/"
  cp -R "$ROOT/conditions/3/eslint-rules" "$work/tools/conditions3/"
  cp "$delivered" "$work/tools/delivered-vitest.config.ts"
  {
    echo "STRYKER_VERSION=$(jq -r '."@stryker-mutator/core"' "$ROOT/harness/tool-versions.json")"
    echo "VITEST_ESLINT_PLUGIN_VERSION=$(jq -r '."@vitest/eslint-plugin"' "$ROOT/conditions/3/devDependencies.json")"
    echo "STRYKER_TIMEOUT_MS=$STRYKER_TIMEOUT_MS"
  } > "$work/tools/versions.env"
  mkdir -p "$work/m/out"
  mv "$work/tools" "$work/m/tools"
  rsync -a --exclude node_modules --exclude dist --exclude coverage "$run_dir/app/" "$work/m/app/"

  # ---- VM ----
  mark vm start
  vm_create "$vm"
  vm_block_github "$vm"
  vm_put "$work/m" "$vm" "$VM_HOME/m"
  mark vm end
  log "measuring in $vm"
  mark vm_measure start
  vm_run_detached "$vm" "$VM_HOME/m/tools/measure-in-vm.sh" "$VM_HOME/m/out/done" "$POLL_SEC"
  mark vm_measure end
  vm_get "$vm" "$VM_HOME/m/out" "$work/out"
  vm_rm "$vm"
  rsync -a "$work/out/" "$raw/"
fi

# ---- acceptance tests (Mac) ----
mark acceptance start
acc="$ROOT/acceptance"
if [ -f "$raw/dist.tgz" ]; then
  [ -d "$acc/node_modules" ] || (cd "$acc" && npm ci > /dev/null)
  (cd "$acc" && npx playwright install chromium > /dev/null)
  mkdir -p "$raw/acceptance-dist" && tar -xzf "$raw/dist.tgz" -C "$raw/acceptance-dist"
  die_if_symlinks "$raw/acceptance-dist" "the build output (dist.tgz)"
  log "running the acceptance tests"
  (cd "$acc" && APP_DIST="$raw/acceptance-dist/dist" PW_JSON_OUTPUT="$raw/acceptance.json" PW_TEST_DIR="$test_dir" \
    npx playwright test --output "$raw/acceptance-results" > "$raw/acceptance.log" 2>&1) || true
else
  log "build failed: every acceptance criterion counts as failed"
fi
mark acceptance end

node "$ROOT/harness/lib/metrics.mjs" "$run_dir" > "$run_dir/metrics.json.new"
if [ "$ONLY_ACCEPTANCE" = 1 ]; then
  # Only the acceptance tests were measured now: keep the commit of the earlier measurement.
  prev_commit="$(jq -c '.harness_commit' "$run_dir/metrics.json" 2> /dev/null || echo null)"
  prev_dirty="$(jq -c '.harness_dirty' "$run_dir/metrics.json" 2> /dev/null || echo null)"
  jq --argjson c "$harness_commit" --argjson d "$harness_dirty" \
    --argjson pc "${prev_commit:-null}" --argjson pd "${prev_dirty:-null}" \
    '.harness_commit = $pc | .harness_dirty = $pd
     | .acceptance.measured_with_commit = $c | .acceptance.measured_with_dirty = $d' \
    "$run_dir/metrics.json.new" > "$run_dir/metrics.json"
else
  jq --argjson c "$harness_commit" --argjson d "$harness_dirty" \
    '.harness_commit = $c | .harness_dirty = $d' "$run_dir/metrics.json.new" > "$run_dir/metrics.json"
fi
rm -f "$run_dir/metrics.json.new"
log "done: $run_dir/metrics.json"
