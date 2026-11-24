#!/usr/bin/env bash
# Checks runs/<run-id>/ (except raw/) before committing it: e-mail addresses (other than
# example domains and noreply@anthropic.com), /Users/ and /home/<name> paths (other than
# /home/agent), organizationUuid / accountUuid / userEmail, and the words in .private-words
# (one per line, case-insensitive; skipped when the file does not exist), and symbolic links
# (reported, never followed). Exit 1 on a finding.
#
#   harness/check-publishable.sh <run-id>
#
# PRIVATE_WORDS_FILE overrides the location of .private-words (default: the repository root).
set -euo pipefail
source "$(dirname "$0")/lib.sh"
run_id=${1:-}
[ -n "$run_id" ] || die "usage: check-publishable.sh <run-id>"
check_run_id "$run_id"
[ -d "$RUNS_DIR/$run_id" ] || die "$RUNS_DIR/$run_id not found"
node "$ROOT/harness/lib/check-publishable.mjs" "$RUNS_DIR/$run_id" "${PRIVATE_WORDS_FILE:-$ROOT/.private-words}"
