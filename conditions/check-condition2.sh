#!/usr/bin/env bash
# Checks that conditions/2/vitest.config.ts differs from scaffold/vitest.config.ts
# only by the added coverage thresholds (statements 100, branches 100).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
base="$root/scaffold/vitest.config.ts"
cond="$root/conditions/2/vitest.config.ts"

diff_out="$(diff "$base" "$cond" || true)"
removed="$(printf '%s\n' "$diff_out" | grep -c '^<' || true)"
added="$(printf '%s\n' "$diff_out" | grep '^>' || true)"
expected_added='>       thresholds: {
>         statements: 100,
>         branches: 100,
>       },'

if [ "$removed" -ne 0 ] || [ "$added" != "$expected_added" ]; then
  echo "NG: conditions/2/vitest.config.ts differs from the scaffold by more than the thresholds" >&2
  printf '%s\n' "$diff_out" >&2
  exit 1
fi
echo "OK: only the thresholds (statements 100, branches 100) are added"
