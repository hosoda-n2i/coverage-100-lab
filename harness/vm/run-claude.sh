#!/bin/sh
# Runs inside the VM. Reads /home/agent/out/env.sh and /home/agent/out/prompt.md.
# Writes claude.json, claude.stderr, started_at, finished_at, exit_code to /home/agent/out/.
OUT=/home/agent/out
. "$OUT/env.sh"
echo $$ > "$OUT/exit_code.pid"
cd /home/agent/workspace/app || exit 1
date -u +%Y-%m-%dT%H:%M:%SZ > "$OUT/started_at"
date +%s > "$OUT/started_epoch"
# The GitHub token that the sandbox provides is not needed; keep it away from the agent.
timeout --signal=TERM --kill-after=60 "$TIME_LIMIT_SEC" \
  env -u GH_TOKEN -u GITHUB_TOKEN \
  claude -p "$(cat "$OUT/prompt.md")" --model "$MODEL" --effort "$EFFORT" --output-format json \
  > "$OUT/claude.json" 2> "$OUT/claude.stderr" < /dev/null
code=$?
date -u +%Y-%m-%dT%H:%M:%SZ > "$OUT/finished_at"
date +%s > "$OUT/finished_epoch"
echo "$code" > "$OUT/exit_code"
