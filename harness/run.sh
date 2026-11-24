#!/usr/bin/env bash
# Runs one build in a fresh VM and collects the result into runs/<run-id>/.
#
#   harness/run.sh <condition 1|2|3|4> <run-id> [<base-run-id>]   (conditions 3 and 4 need the condition 2 run id)
#
# Environment overrides (for checking the script):
#   MODEL (claude-opus-5-5)  EFFORT (high)  PROMPT_FILE (by condition)  TIME_LIMIT_SEC (14400 = 4 h)
#   POLL_SEC (30)
set -euo pipefail
source "$(dirname "$0")/lib.sh"

condition=${1:-}
run_id=${2:-}
base_id=${3:-}
[[ "$condition" =~ ^[1234]$ ]] && [ -n "$run_id" ] || die "usage: run.sh <1|2|3|4> <run-id> [<base-run-id>]"
check_run_id "$run_id"
case "$condition" in 3 | 4) [ -n "$base_id" ] || die "condition $condition needs the run id of a condition 2 run" ;; esac

MODEL=${MODEL:-claude-opus-5-5}
EFFORT=${EFFORT:-high}
TIME_LIMIT_SEC=${TIME_LIMIT_SEC:-14400}
POLL_SEC=${POLL_SEC:-30}

out="$RUNS_DIR/$run_id"
[ -e "$out" ] && die "$out already exists"
vm="cov-lab-$run_id"
guard_vm_name "$vm"

work="$(mktemp -d)"
cleanup() {
  vm_rm "$vm"
  rm -rf "$work"
}
trap cleanup EXIT
keep_mac_awake
# The scripts and tests in use, recorded in run.json (taken now: the run takes hours).
harness_commit="$(harness_commit_json)"
harness_dirty="$(harness_dirty_json)"

# ---- 1. Input -------------------------------------------------------------------------------
mkdir -p "$work/app" "$work/out"
case "$condition" in
  1 | 2)
    rsync -a --exclude node_modules --exclude dist --exclude coverage "$ROOT/scaffold/" "$work/app/"
    mkdir -p "$work/app/docs"
    cp "$ROOT/spec/task-board.md" "$work/app/docs/spec.md"
    if [ "$condition" = 2 ]; then cp "$ROOT/conditions/2/vitest.config.ts" "$work/app/vitest.config.ts"; fi
    ;;
  3 | 4)
    check_run_id "$base_id"
    base_app="$RUNS_DIR/$base_id/app"
    [ -d "$base_app" ] || die "$base_app not found"
    base_cond="$(jq -r .condition "$RUNS_DIR/$base_id/run.json")"
    [ "$base_cond" = 2 ] || die "base run $base_id is condition $base_cond, not 2"
    rsync -a "$base_app/" "$work/app/"
    if [ "$condition" = 3 ]; then
      cp "$ROOT/conditions/3/eslint.tests.config.js" "$work/app/"
      rsync -a "$ROOT/conditions/3/eslint-rules/" "$work/app/eslint-rules/"
    fi
    ;;
esac

if [ -n "${PROMPT_FILE:-}" ]; then
  cp "$PROMPT_FILE" "$work/out/prompt.md"
  # Record a repo-relative path, or only the file name for files outside the repo.
  prompt_abs="$(cd "$(dirname "$PROMPT_FILE")" && pwd)/$(basename "$PROMPT_FILE")"
  case "$prompt_abs" in
    "$ROOT"/*) prompt_source="${prompt_abs#"$ROOT"/}" ;;
    *) prompt_source="(outside the repo) $(basename "$PROMPT_FILE")" ;;
  esac
else
  case "$condition" in
    1) cat "$ROOT/prompts/build.md" > "$work/out/prompt.md"; prompt_source="prompts/build.md" ;;
    2) cat "$ROOT/prompts/build.md" "$ROOT/prompts/build-coverage.md" > "$work/out/prompt.md"
       prompt_source="prompts/build.md + prompts/build-coverage.md" ;;
    3) cat "$ROOT/prompts/remediate.md" > "$work/out/prompt.md"; prompt_source="prompts/remediate.md" ;;
    4) cat "$ROOT/prompts/mutation.md" > "$work/out/prompt.md"; prompt_source="prompts/mutation.md" ;;
  esac
fi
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

# ---- 3. Put the input in, install, first commit ---------------------------------------------
vm_put "$work/app" "$vm" "$VM_HOME/workspace/app"
vm_put "$work/out" "$vm" "$VM_HOME/out"
log "npm ci"
vm_sh "$vm" "cd $VM_HOME/workspace/app && npm ci > $VM_HOME/out/npm-ci.log 2>&1" || die "npm ci failed (see VM log)"
if [ "$condition" = 3 ]; then
  plugin_ver="$(jq -r '."@vitest/eslint-plugin"' "$ROOT/conditions/3/devDependencies.json")"
  vm_sh "$vm" "cd $VM_HOME/workspace/app && npm install -D -E @vitest/eslint-plugin@$plugin_ver >> $VM_HOME/out/npm-ci.log 2>&1 \
    && npm pkg set 'scripts.lint:tests=eslint -c eslint.tests.config.js tests'" || die "installing the test linter failed"
fi
if [ "$condition" = 4 ]; then
  # mutator needs Node.js 24+. (The skills it writes go to the app's .claude/skills/, not to the
  # user skills directory checked above: they are part of this condition.)
  node_major="$(vm_sh "$vm" "node -p 'process.versions.node.split(\".\")[0]'" | tail -n 1 | tr -d ' \r')"
  [[ "$node_major" =~ ^[0-9]+$ ]] && [ "$node_major" -ge 24 ] \
    || die "mutator needs Node.js 24 or later; the VM has '$node_major'"
  mutator_ver="$(jq -r '."@mizchi/mutator"' "$ROOT/harness/tool-versions.json")"
  # typecheck off: mutator's type check reads only tsconfig.json, which in this app lists no files
  # (project references), and stops with "Could not find source file".
  vm_sh "$vm" "cd $VM_HOME/workspace/app && npm install -D -E @mizchi/mutator@$mutator_ver >> $VM_HOME/out/npm-ci.log 2>&1 \
    && npx mutator init-skill >> $VM_HOME/out/npm-ci.log 2>&1 \
    && printf '{ \"typecheck\": false }\n' > mutator.config.json \
    && { grep -qx '.mutator/' .gitignore 2>/dev/null || printf '.mutator/\n' >> .gitignore; }" \
    || die "installing mutator failed"
fi
vm_sh "$vm" "cd $VM_HOME/workspace/app && git init -q && git config user.name 'Experiment Runner' \
  && git config user.email 'runner@example.invalid' && git add -A && git commit -q -m 'Initial input'" \
  || die "git init failed"

# ---- 4. Run Claude --------------------------------------------------------------------------
log "running claude ($MODEL, effort $EFFORT, limit ${TIME_LIMIT_SEC}s) in $vm"
vm_run_detached "$vm" "$VM_HOME/out/run-claude.sh" "$VM_HOME/out/exit_code" "$POLL_SEC"
log "claude finished (exit $(vm_sh "$vm" "cat $VM_HOME/out/exit_code"))"

# ---- 5. Collect -----------------------------------------------------------------------------
vm_sh "$vm" "cd $VM_HOME/workspace/app \
  && git log --stat > $VM_HOME/out/git-log.txt 2>&1; git status --porcelain=v1 > $VM_HOME/out/git-status.txt 2>&1; \
  tar -czf $VM_HOME/out/app.tgz --exclude=./node_modules --exclude=./dist --exclude=./coverage --exclude=./.git --exclude=./.mutator . ; \
  cp .mutator/report/mutation.json $VM_HOME/out/mutator-mutation.json 2>/dev/null; \
  mkdir -p $VM_HOME/out/sessions && cp -R $VM_HOME/.claude/projects/. $VM_HOME/out/sessions/ 2>/dev/null; rm -rf $VM_HOME/out/sessions/lost+found; true"
mkdir -p "$out/raw" "$out/app"
vm_get "$vm" "$VM_HOME/out" "$work/vmout"
tar -xzf "$work/vmout/app.tgz" -C "$out/app"
# Symbolic links in the app could point at files on the Mac. Record them; measure.sh stops on them.
app_symlinks="$(cd "$out/app" && find . -type l -print0 | jq -Rs 'split("\u0000") | map(select(. != ""))')"
if [ "$(jq length <<< "$app_symlinks")" != 0 ]; then
  log "WARNING: symbolic links in $out/app (measure.sh will refuse this run):"
  jq -r '.[]' <<< "$app_symlinks" >&2
fi
cp "$work/vmout/git-log.txt" "$out/git-log.txt"
cp "$work/vmout/git-status.txt" "$out/git-status.txt"
cp "$work/vmout/prompt.md" "$out/prompt.md"
cp -R "$work/vmout/sessions" "$out/raw/sessions"
for f in claude.stderr npm-ci.log mutator-mutation.json; do cp "$work/vmout/$f" "$out/raw/$f" 2>/dev/null || true; done

# Values written in the VM: use them only as checked integers (null when they are not).
exit_code="$(vm_int_or_null "$work/vmout/exit_code")"
started_epoch="$(vm_int_or_null "$work/vmout/started_epoch")"
finished_epoch="$(vm_int_or_null "$work/vmout/finished_epoch")"

# claude.json: keep it only if it parses; drop fields that could identify the account.
if jq -e . "$work/vmout/claude.json" > /dev/null 2>&1; then
  removed="$(node "$ROOT/harness/lib/sanitize-claude-json.mjs" "$work/vmout/claude.json" "$out/claude.json")"
else
  cp "$work/vmout/claude.json" "$out/raw/claude.json.unparsed" 2>/dev/null || true
  removed="[]"
fi

timed_out=false
[ "$exit_code" = 124 ] || [ "$exit_code" = 137 ] && timed_out=true
jq -n \
  --arg run_id "$run_id" --argjson condition "$condition" --arg base_run_id "$base_id" \
  --arg model "$MODEL" --arg effort "$EFFORT" --arg prompt "$prompt_source" \
  --argjson time_limit_sec "$TIME_LIMIT_SEC" --arg vm "$vm" \
  --arg started_at "$(cat "$work/vmout/started_at")" --arg finished_at "$(cat "$work/vmout/finished_at")" \
  --argjson started_epoch "$started_epoch" --argjson finished_epoch "$finished_epoch" \
  --argjson exit_code "$exit_code" --argjson timed_out "$timed_out" --argjson removed_fields "$removed" \
  --argjson skills_dir_entries "$skills_entries" --argjson app_symlinks "$app_symlinks" \
  --argjson harness_commit "$harness_commit" --argjson harness_dirty "$harness_dirty" \
  '{run_id: $run_id, condition: $condition, base_run_id: (if $base_run_id == "" then null else $base_run_id end),
    model: $model, effort: $effort, prompt: $prompt, time_limit_sec: $time_limit_sec, vm: $vm,
    started_at: $started_at, finished_at: $finished_at,
    wall_sec: (if $started_epoch != null and $finished_epoch != null then $finished_epoch - $started_epoch else null end),
    claude_exit_code: $exit_code, timed_out: $timed_out, skills_dir_entries: $skills_dir_entries,
    app_symlink_count: ($app_symlinks | length), app_symlinks: $app_symlinks,
    removed_fields_from_claude_json: $removed_fields,
    harness_commit: $harness_commit, harness_dirty: $harness_dirty}' \
  > "$out/run.json"
log "done: $out"

# A run where Claude failed (not a time-out) must not go on to be measured.
status="$(claude_run_status "$exit_code")"
if [ "$status" != 0 ]; then
  log "ERROR: claude exited with $exit_code; the output is in $out but this run is a failure"
  if [ -f "$out/claude.json" ]; then
    # The first 200 characters of the result, with control characters replaced.
    jq -r '(.result // "") | tostring | .[0:200] | gsub("[[:cntrl:]]"; " ")' "$out/claude.json" >&2 || true
  fi
  exit "$status"
fi
