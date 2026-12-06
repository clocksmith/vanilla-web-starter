#!/usr/bin/env bash
# Zero-dependency validation gate for vanilla-web-starter.
#
#   bash tool/check.sh           full gate (syntax, boundaries, declaration mirror, node unit tests, real Chrome tests, smoke self-test, app smoke)
#   bash tool/check.sh --quick   fast local checks (syntax, boundaries, declaration mirror, node unit tests)
set -uo pipefail
cd "$(dirname "$0")/.."

mode=full
case "${1:-}" in
  '') ;;
  --quick) mode=quick ;;
  *)
    echo "Usage: bash tool/check.sh [--quick]" >&2
    exit 2
    ;;
esac

quick_steps=(
  'syntax|node tool/check_syntax.mjs'
  'boundaries|node tool/check_boundaries.mjs'
  'declaration mirror|node tool/check_types.mjs'
  'unit tests|node --test packages/core/test/*.test.mjs example/test/taskRepository.test.mjs tool/test/check_boundaries.test.mjs tool/test/check_types.test.mjs tool/test/smoke_browser_node.test.mjs tool/test/vendor_dom.test.mjs'
)
full_only_steps=(
  'browser tests|node tool/test_browser.mjs'
  'smoke self-test|node tool/test/smoke_selftest.mjs'
  'browser smoke|node tool/smoke_browser.mjs'
)

steps=("${quick_steps[@]}")
if [ "$mode" = full ]; then steps+=("${full_only_steps[@]}"); fi
total=${#steps[@]}

log=$(mktemp)
trap 'rm -f "$log"' EXIT
skipped=()
started=$SECONDS
index=0
for step in "${steps[@]}"; do
  index=$((index + 1))
  name=${step%%|*}
  command=${step#*|}
  echo "==> [$index/$total] $name: $command"
  step_started=$SECONDS
  bash -c "$command" 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  if [ "$status" -ne 0 ]; then
    echo "CHECK FAILED at step $index/$total \"$name\" (exit $status); the steps after it did not run. Rerun it alone with: $command"
    exit 1
  fi
  if grep -q '^SKIPPED:' "$log"; then skipped+=("$name"); fi
  echo "    ok: $name ($((SECONDS - step_started))s)"
done

label="All $total checks passed"
if [ "$mode" = quick ]; then
  label="Quick check passed ($total steps; browser tests and smoke checks run in bash tool/check.sh)"
fi
if [ ${#skipped[@]} -gt 0 ]; then
  joined=$(printf '%s, ' "${skipped[@]}")
  echo "$label in $((SECONDS - started))s, but these steps were SKIPPED because no browser was found: ${joined%, }."
else
  echo "$label in $((SECONDS - started))s."
fi
