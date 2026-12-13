#!/usr/bin/env bash
# One worker per viewport on the same runner. Each verify process owns its
# dev server, Vite optimizer cache, scratch Redis and browser. Output paths
# already include the width, so both workers can share the artifact.
set -euo pipefail
read -r -a features <<< "${FEATURES:?Missing journey selection}"
args=()
for feature in "${features[@]}"; do
  args+=(--journey "$feature")
done
if (( ${#args[@]} == 0 )); then exit 1; fi

if [[ "${FAILURE_SCREENSHOTS:-false}" == true ]]; then args+=(--failure-screenshots); fi

run_width() {
  JOURNEY_VITE_CACHE="node_modules/.vite-journeys-$1" node scripts/verify-page.mjs \
    "${args[@]}" --widths "$1" --local "http://localhost:$2" --out "$RUNNER_TEMP/verify-page"
}

run_width 1280 5199 &
desktop=$!
run_width 390 5200 &
phone=$!
# Wait for both, including when the first fails, to preserve all evidence.
status=0
wait "$desktop" || status=1
wait "$phone" || status=1
exit "$status"
