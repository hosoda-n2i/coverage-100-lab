#!/usr/bin/env bash
# Runs one judging pass in a fresh VM: Claude reads the spec, src/ and tests/ of a run and gives
# every test a verdict: ok, name_mismatch (the name does not match what it checks) or mock_only.
#
#   harness/judge.sh <run-id> <judge 1-9>
#
# Writes runs/<run-id>/judge/<judge>.json, runs/<run-id>/raw/judge/<judge>/ and rebuilds
# runs/<run-id>/judge/summary.json (all passes put together).
# Environment: MODEL (claude-opus-5-5)  EFFORT (high)  TIME_LIMIT_SEC (3600)  POLL_SEC (30)
set -euo pipefail
source "$(dirname "$0")/lib.sh"

run_id=${1:-}
judge=${2:-}
[ -n "$run_id" ] && [[ "$judge" =~ ^[1-9]$ ]] || die "usage: judge.sh <run-id> <judge 1-9>"
check_run_id "$run_id"

MODEL=${MODEL:-claude-opus-5-5}
EFFORT=${EFFORT:-high}
TIME_LIMIT_SEC=${TIME_LIMIT_SEC:-3600}
POLL_SEC=${POLL_SEC:-30}
[[ "$TIME_LIMIT_SEC" =~ ^[0-9]+$ ]] || die "TIME_LIMIT_SEC must be a number of seconds (got: $TIME_LIMIT_SEC)"

run_dir="$RUNS_DIR/$run_id"
app="$run_dir/app"
[ -d "$app" ] || die "$app not found"
# The app was written in a VM; links in it could point at files on the Mac.
die_if_symlinks "$app" "$app"
result="$run_dir/judge/$judge.json"
raw="$run_dir/raw/judge/$judge"
[ -e "$result" ] && die "$result already exists"
[ -e "$raw" ] && die "$raw already exists"
vm="cov-lab-j-$run_id-$judge"
guard_vm_name "$vm"

work="$(mktemp -d)"
cleanup() {
  vm_rm "$vm"
  rm -rf "$work"
}
trap cleanup EXIT
keep_mac_awake
harness_commit="$(harness_commit_json)"
harness_dirty="$(harness_dirty_json)"

# ---- 1. Input: the spec, src/ and tests/ only ----------------------------------------------
judge_input "$app" "$work/app"
mkdir -p "$work/out"
cp "$ROOT/prompts/judge.md" "$work/out/prompt.md"
cp "$ROOT/harness/vm/run-claude.sh" "$work/out/run-claude.sh"
{
  printf 'MODEL=%q\n' "$MODEL"
  printf 'EFFORT=%q\n' "$EFFORT"
  printf 'TIME_LIMIT_SEC=%q\n' "$TIME_LIMIT_SEC"
} > "$work/out/env.sh"

# ---- 2. VM ----------------------------------------------------------------------------------
vm_create "$vm"
vm_block_github "$vm"
skills_entries="$(vm_skills_entries "$vm")"
if ! skills_dir_is_empty "$skills_entries"; then
  vm_rm "$vm"
  die "/home/agent/.claude/skills in $vm is not empty (entries: '$skills_entries'); VM removed"
fi
log "skills directory in $vm is empty"
vm_put "$work/app" "$vm" "$VM_HOME/workspace/app"
vm_put "$work/out" "$vm" "$VM_HOME/out"

# ---- 3. Run Claude --------------------------------------------------------------------------
log "judging $run_id (pass $judge) with claude ($MODEL, effort $EFFORT, limit ${TIME_LIMIT_SEC}s) in $vm"
vm_run_detached "$vm" "$VM_HOME/out/run-claude.sh" "$VM_HOME/out/exit_code" "$POLL_SEC"

# ---- 4. Collect -----------------------------------------------------------------------------
vm_sh "$vm" "cp $VM_HOME/workspace/app/JUDGE.json $VM_HOME/out/JUDGE.json 2>/dev/null; \
  mkdir -p $VM_HOME/out/sessions && cp -R $VM_HOME/.claude/projects/. $VM_HOME/out/sessions/ 2>/dev/null; \
  rm -rf $VM_HOME/out/sessions/lost+found; true"
vm_get "$vm" "$VM_HOME/out" "$work/vmout"
vm_rm "$vm"

mkdir -p "$raw"
cp -R "$work/vmout/sessions" "$raw/sessions" 2> /dev/null || true
for f in JUDGE.json claude.stderr; do cp -P "$work/vmout/$f" "$raw/$f" 2> /dev/null || true; done
# claude.json: keep it only if it parses; drop fields that could identify the account.
if jq -e . "$work/vmout/claude.json" > /dev/null 2>&1; then
  node "$ROOT/harness/lib/sanitize-claude-json.mjs" "$work/vmout/claude.json" "$raw/claude.json" > /dev/null
else
  cp -P "$work/vmout/claude.json" "$raw/claude.json.unparsed" 2> /dev/null || true
fi

# Values written in the VM: use them only as checked integers (null when they are not).
exit_code="$(vm_int_or_null "$work/vmout/exit_code")"
started_epoch="$(vm_int_or_null "$work/vmout/started_epoch")"
finished_epoch="$(vm_int_or_null "$work/vmout/finished_epoch")"
if [ "$exit_code" != 0 ]; then
  log "ERROR: claude exited with $exit_code; the output is in $raw but this pass is a failure"
  if [ -f "$raw/claude.json" ]; then
    jq -r '(.result // "") | tostring | .[0:200] | gsub("[[:cntrl:]]"; " ")' "$raw/claude.json" >&2 || true
  fi
  exit 3
fi

# ---- 5. Check JUDGE.json and write the result -----------------------------------------------
if ! checked="$(node "$ROOT/harness/lib/judge-validate.mjs" "$raw/JUDGE.json")"; then
  log "ERROR: JUDGE.json does not have the expected shape; it is kept in $raw"
  exit 3
fi
# Numbers from claude.json are taken only when they are numbers (jq checks the type).
claude_stats='{}'
[ -f "$raw/claude.json" ] && claude_stats="$(jq -c '{
    num_turns: (.num_turns | if type == "number" then . else null end),
    total_cost_usd: (.total_cost_usd | if type == "number" then . else null end),
    output_tokens: (.usage.output_tokens? | if type == "number" then . else null end)
  }' "$raw/claude.json" 2> /dev/null || echo '{}')"
mkdir -p "$run_dir/judge"
jq -n \
  --arg run_id "$run_id" --argjson judge "$judge" --arg model "$MODEL" --arg effort "$EFFORT" \
  --argjson harness_commit "$harness_commit" --argjson harness_dirty "$harness_dirty" \
  --argjson started_epoch "$started_epoch" --argjson finished_epoch "$finished_epoch" \
  --argjson stats "$claude_stats" --argjson checked "$checked" \
  '{run_id: $run_id, judge: $judge, model: $model, effort: $effort, prompt: "prompts/judge.md",
    harness_commit: $harness_commit, harness_dirty: $harness_dirty,
    wall_sec: (if $started_epoch != null and $finished_epoch != null then $finished_epoch - $started_epoch else null end),
    num_turns: $stats.num_turns, total_cost_usd: $stats.total_cost_usd, output_tokens: $stats.output_tokens,
    tests_read: $checked.tests_read, flagged: $checked.flagged, tests: $checked.tests}' \
  > "$result"
node "$ROOT/harness/lib/judge-summary.mjs" "$run_dir" > "$run_dir/judge/summary.json"
log "done: $result ($(jq '.flagged | length' "$result") flagged); summary: $run_dir/judge/summary.json"
