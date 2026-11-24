# Common helpers for run.sh and measure.sh. Source this file.
# shellcheck shell=bash

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNS_DIR="$ROOT/runs"
VM_HOME=/home/agent

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

now_iso() { date -u +%Y-%m-%dT%H:%M:%SZ; }

check_run_id() {
  [[ "$1" =~ ^[a-z0-9][a-z0-9-]{0,40}$ ]] || die "run id must match [a-z0-9-] (got: $1)"
}

# Only VMs named cov-lab-* are ever touched by these scripts.
guard_vm_name() {
  case "$1" in
    cov-lab-*) ;;
    *) die "VM name must start with cov-lab- (got: $1)" ;;
  esac
}

vm_exists() { sbx ls 2>/dev/null | awk 'NR>1 {print $1}' | grep -qx "$1"; }

vm_create() {
  local name=$1
  guard_vm_name "$name"
  vm_exists "$name" && die "VM $name already exists"
  log "creating VM $name"
  (cd "$ROOT" && sbx env create --force --name "$name" vm) > /dev/null || die "sbx env create failed for $name"
}

# Blocks GitHub for the VM and verifies it. On failure the VM is removed and the script stops.
vm_block_github() {
  local name=$1 code
  guard_vm_name "$name"
  sbx policy deny network --sandbox "$name" "github.com,**.github.com,**.githubusercontent.com" > /dev/null \
    || { vm_rm "$name"; die "could not add the GitHub deny rule for $name"; }
  code="$(sbx exec "$name" curl -s -o /dev/null -w '%{http_code}' https://api.github.com/ 2>/dev/null || true)"
  code="${code: -3}" # sbx may print a "sandbox started" line before the output
  if [ "$code" != "403" ]; then
    vm_rm "$name"
    die "GitHub is not blocked in $name (api.github.com returned '$code'); VM removed"
  fi
  log "GitHub blocked in $name (api.github.com -> 403)"
}

vm_rm() {
  local name=$1
  guard_vm_name "$name"
  if vm_exists "$name"; then
    log "removing VM $name"
    sbx rm --force "$name" > /dev/null || log "WARNING: sbx rm failed for $name"
  fi
}

# Runs a command in the VM with sh (bash -c prints a banner on stdout).
vm_sh() {
  local name=$1
  shift
  sbx exec "$name" sh -c "$*"
}

# Copies a local directory's contents to an absolute VM path and gives it to the agent user.
# (sbx cp keeps the host UID, which the agent user cannot write to.)
vm_put() {
  local src=$1 name=$2 dst=$3
  sbx cp "$src" "$name:$dst" > /dev/null || die "sbx cp to $name:$dst failed"
  sbx exec -u root "$name" chown -R agent:agent "$dst" || die "chown $dst failed"
}

vm_get() {
  local name=$1 src=$2 dst=$3
  sbx cp "$name:$src" "$dst" > /dev/null || die "sbx cp from $name:$src failed"
}

# Starts a script in the VM detached from the sbx exec session, then waits for <done-file>.
# The VM stops about 20-30 s after the last sbx exec session ends, which kills every process
# in it. So one session stays attached (a wait loop) until the done file appears; if that
# session drops, it is attached again. The script must write its PID to <done-file>.pid.
# Usage: vm_run_detached <vm> <script-in-vm> <done-file-in-vm> <poll-seconds>
vm_run_detached() {
  local name=$1 script=$2 done_file=$3 poll=${4:-30} code
  vm_sh "$name" "nohup setsid sh '$script' > /dev/null 2>&1 < /dev/null &"
  while true; do
    code=0
    sbx exec "$name" sh -c "sleep 2; while [ ! -f '$done_file' ]; do
        kill -0 \"\$(cat '$done_file.pid' 2>/dev/null)\" 2>/dev/null || exit 3
        sleep $poll
      done" 2>/dev/null || code=$?
    [ "$code" = 0 ] && return 0
    [ "$code" = 3 ] && die "the script in $name stopped without writing $done_file"
    log "keep-alive session to $name ended (exit $code); attaching again"
    sleep 2
  done
}

# Keeps the Mac awake while this script runs (macOS only).
keep_mac_awake() {
  if command -v caffeinate > /dev/null; then caffeinate -i -w $$ & fi
}

# Number of entries (including dot files) in the VM's Claude skills directory.
# The directory is a read-only mount of a folder that Docker Sandboxes manages on the Mac;
# anything in it would reach the Claude under test. A missing directory counts as 0.
vm_skills_entries() {
  local out
  out="$(vm_sh "$1" 'd=/home/agent/.claude/skills; if [ -d "$d" ]; then ls -A "$d" | wc -l; else echo 0; fi' 2>/dev/null || true)"
  # sbx may print a "sandbox started" line before the output: keep the last line only.
  printf '%s\n' "$out" | tail -n 1 | tr -d ' '
}

# Succeeds only when the count is exactly 0.
skills_dir_is_empty() {
  [[ "$1" =~ ^[0-9]+$ ]] && [ "$1" -eq 0 ]
}

# Prints the symbolic links under a directory (one path per line), for files that came from a VM.
list_symlinks() {
  find "$1" -type l
}

# Stops when a directory that came from a VM contains symbolic links: on the Mac they could
# point at files outside the directory.
die_if_symlinks() {
  local dir=$1 what=$2 links
  links="$(list_symlinks "$dir")"
  if [ -n "$links" ]; then
    log "symbolic links in $what:"
    printf '%s\n' "$links" >&2
    die "$what contains symbolic links; stopped"
  fi
}

# Prints the content of a file that came from a VM if it is a non-negative integer, else "null"
# (with a warning). Such values must never reach bash arithmetic unchecked: $(( )) runs command
# substitutions in strings like a[$(cmd)].
vm_int_or_null() {
  local file=$1 v
  v="$(cat "$file" 2> /dev/null || true)"
  if [[ "$v" =~ ^[0-9]+$ ]]; then
    printf '%s\n' "$v"
  else
    log "WARNING: $(basename "$file") from the VM is not a number; recorded as null"
    echo null
  fi
}

# Exit status for run.sh from Claude's exit code: 0 when Claude finished (0) or hit the time
# limit (124, 137; those runs are measured too), 3 otherwise (including a missing code).
claude_run_status() {
  case "$1" in
    0 | 124 | 137) echo 0 ;;
    *) echo 3 ;;
  esac
}

# The commit of the scripts and tests in use, as a JSON string (null when git cannot tell):
# the last commit that changed anything outside runs/ and report/, so that commits that only
# add results do not change the value.
harness_commit_json() {
  local c
  c="$(git -C "$ROOT" log -1 --format=%H -- . ':(exclude)runs' ':(exclude)report' 2> /dev/null || true)"
  if [[ "$c" =~ ^[0-9a-f]{40,64}$ ]]; then printf '"%s"\n' "$c"; else echo null; fi
}

# true when the repository has uncommitted changes (untracked files included) outside runs/
# and report/, false when it has none, null when git cannot tell.
harness_dirty_json() {
  local s
  s="$(git -C "$ROOT" status --porcelain -- . ':(exclude)runs' ':(exclude)report' 2> /dev/null)" \
    || { echo null; return; }
  if [ -n "$s" ]; then echo true; else echo false; fi
}

# Copies the judging input from an app: docs/spec.md, src/ and tests/ only. No config files,
# package.json, REMEDIATION.md or server/, so that the judging Claude cannot tell the condition.
judge_input() {
  local app=$1 dst=$2
  [ -f "$app/docs/spec.md" ] && [ -d "$app/src" ] && [ -d "$app/tests" ] \
    || die "$app needs docs/spec.md, src/ and tests/"
  mkdir -p "$dst/docs"
  cp "$app/docs/spec.md" "$dst/docs/spec.md"
  rsync -a "$app/src/" "$dst/src/"
  rsync -a "$app/tests/" "$dst/tests/"
}
