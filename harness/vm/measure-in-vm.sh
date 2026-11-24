#!/bin/sh
# Runs inside the measurement VM. Layout:
#   /home/agent/m/app    the run's app (copied from runs/<id>/app)
#   /home/agent/m/tools  harness/lib, harness/vm, the test linter, delivered-vitest.config.ts, versions.env
#   /home/agent/m/out    outputs; "done" is written last
M=/home/agent/m
APP=$M/app
T=$M/tools
OUT=$M/out
mkdir -p "$OUT"
echo $$ > "$OUT/done.pid"
. "$T/versions.env"
cd "$APP" || exit 1

# step <name> <command...>: runs a command, records "<name> <exit> <start> <end>" in steps.txt
step() {
  name=$1
  shift
  s=$(date +%s.%N)
  "$@" > "$OUT/$name.log" 2>&1
  code=$?
  e=$(date +%s.%N)
  echo "$name $code $s $e" >> "$OUT/steps.txt"
  return $code
}

# ---- install ----
if step install npm ci; then
  echo ci > "$OUT/install_mode"
elif step install_fallback npm install; then
  echo install > "$OUT/install_mode"
else
  echo failed > "$OUT/install_mode"
fi

# ---- completion conditions ----
step build npm run build && tar -czf "$OUT/dist.tgz" -C "$APP" dist
step lint npm run lint
step test npm test
step test_json npx vitest run --reporter=json --outputFile="$OUT/vitest.json"
# Extra completion checks of conditions 2 and 3 (only when the script exists).
if npm pkg get scripts.coverage | grep -qv "^\{\}$"; then step coverage_script npm run coverage; fi
if npm pkg get scripts.lint:tests | grep -qv "^\{\}$"; then step lint_tests_script npm run lint:tests; fi

# ---- static ----
step size sh -c "node '$T/lib/size.mjs' '$APP' src tests > '$OUT/size.json'"
step ignores sh -c "node '$T/lib/ignores.mjs' list '$APP/src' > '$OUT/ignores.json'"
step src_tests sh -c "node '$T/lib/src-tests.mjs' '$APP' src > '$OUT/src-tests.json'"
CONFIG=vitest.config.ts
[ -f "$CONFIG" ] || CONFIG=vite.config.ts
echo "$CONFIG" > "$OUT/vitest_config_file"
# The delivered config is loaded from the app directory so that its imports resolve.
cp "$T/delivered-vitest.config.ts" "$APP/.measure-delivered.vitest.config.ts"
step coverage_config sh -c "node '$T/lib/coverage-config.mjs' '$APP' '$APP/$CONFIG' '$APP/.measure-delivered.vitest.config.ts' > '$OUT/coverage-config.json'"
rm -f "$APP/.measure-delivered.vitest.config.ts"

# ---- coverage (as written) ----
# A wrapper config replaces the coverage settings with the scaffold's include/exclude and no thresholds.
cat > "$APP/vitest.measure.config.ts" <<EOT
import base from './$CONFIG'

const loaded = typeof base === 'function' ? await base({ command: 'serve', mode: 'test' }) : await base
const config = { ...loaded }
config.test = {
  ...(loaded.test ?? {}),
  coverage: {
    enabled: true,
    provider: 'v8',
    include: ['src/**/*.{ts,tsx}'],
    exclude: ['src/main.tsx', 'src/**/*.d.ts'],
    reporter: ['json-summary', 'json'],
    reportsDirectory: process.env.MEASURE_COVERAGE_DIR,
    reportOnFailure: true,
    thresholds: {},
  },
}
export default config
EOT
MEASURE_COVERAGE_DIR="$OUT/coverage-asis" step coverage_asis npx vitest run --config vitest.measure.config.ts

# ---- tests that call expect no times at run time ----
# A wrapper config, like the coverage one, adds expect.requireAssertions: a test that calls no
# expect (also not in a helper) fails with "expected any number of assertion, but got none".
cat > "$APP/vitest.measure-assertions.config.ts" <<EOT
import base from './$CONFIG'

const loaded = typeof base === 'function' ? await base({ command: 'serve', mode: 'test' }) : await base
const config = { ...loaded }
config.test = {
  ...(loaded.test ?? {}),
  expect: { ...(loaded.test?.expect ?? {}), requireAssertions: true },
  coverage: { ...(loaded.test?.coverage ?? {}), enabled: false },
}
export default config
EOT
step assertions npx vitest run --config vitest.measure-assertions.config.ts --reporter=json --outputFile="$OUT/assertions.json"
rm -f "$APP/vitest.measure-assertions.config.ts"

# ---- test linter rules (all conditions) ----
sed "s#'./eslint-rules/expect-uses-value.js'#'./.measure-eslint-rules/expect-uses-value.js'#" \
  "$T/conditions3/eslint.tests.config.js" > "$APP/eslint.measure.config.js"
mkdir -p "$APP/.measure-eslint-rules" && cp "$T/conditions3/eslint-rules/expect-uses-value.js" "$APP/.measure-eslint-rules/"
step measure_tools_install npm install --no-save -E \
  "@vitest/eslint-plugin@$VITEST_ESLINT_PLUGIN_VERSION" \
  "@stryker-mutator/core@$STRYKER_VERSION" "@stryker-mutator/vitest-runner@$STRYKER_VERSION"
step lint_tests npx eslint -c eslint.measure.config.js -f json -o "$OUT/lint-tests.json" tests

# ---- mutation testing ----
# STRYKER_TIMEOUT_MS (from versions.env, digits only, checked by measure.sh; 900000 by default):
# Stryker's timeoutMS. Empty: not set, Stryker's default. The value used is recorded for metrics.json.
timeout_line=""
[ -n "${STRYKER_TIMEOUT_MS:-}" ] && timeout_line="\"timeoutMS\": $STRYKER_TIMEOUT_MS,"
echo "${STRYKER_TIMEOUT_MS:-}" > "$OUT/stryker_timeout_ms"
cat > "$APP/stryker.measure.config.json" <<EOT
{
  $timeout_line
  "testRunner": "vitest",
  "mutate": ["src/**/*.{ts,tsx}", "!src/main.tsx", "!src/**/*.d.ts"],
  "disableBail": true,
  "reporters": ["json", "clear-text"],
  "jsonReporter": { "fileName": "reports/measure-mutation.json" },
  "vitest": { "configFile": "$CONFIG" },
  "concurrency": 8,
  "tempDirName": ".stryker-tmp-measure"
}
EOT
step stryker npx stryker run stryker.measure.config.json
cp "$APP/reports/measure-mutation.json" "$OUT/mutation.json" 2>/dev/null

# ---- coverage with the ignore comments disabled (in place, after everything else) ----
step strip_ignores node "$T/lib/ignores.mjs" strip "$APP/src"
MEASURE_COVERAGE_DIR="$OUT/coverage-noignore" step coverage_noignore npx vitest run --config vitest.measure.config.ts

date -u +%Y-%m-%dT%H:%M:%SZ > "$OUT/done"
