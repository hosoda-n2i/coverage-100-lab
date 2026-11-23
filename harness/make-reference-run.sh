#!/usr/bin/env bash
# Puts scaffold/ + reference/ into runs/<run-id>/app as if it were the output of a run,
# to check measure.sh. (No claude.json: the metrics leave the Claude fields empty.)
#   harness/make-reference-run.sh <run-id>
set -euo pipefail
source "$(dirname "$0")/lib.sh"
run_id=${1:-}
[ -n "$run_id" ] || die "usage: make-reference-run.sh <run-id>"
check_run_id "$run_id"
out="$RUNS_DIR/$run_id"
[ -e "$out" ] && die "$out already exists"
mkdir -p "$out/app"
rsync -a --exclude node_modules --exclude dist --exclude coverage "$ROOT/scaffold/" "$out/app/"
rsync -a "$ROOT/reference/" "$out/app/"
mkdir -p "$out/app/docs" && cp "$ROOT/spec/task-board.md" "$out/app/docs/spec.md"
jq -n --arg id "$run_id" '{run_id: $id, condition: "reference", note: "scaffold + reference, made by make-reference-run.sh"}' > "$out/run.json"
log "created $out"
