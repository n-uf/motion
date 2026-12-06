#!/usr/bin/env bash
# The clauses "one rect changes nothing" and "the split does not show" of "a new column's lane is hit on its line":
# the package's whole test corpus, once with every lane's `hits` as `[rect]` and once with each lane's area cut into
# four rects (vitest.config.mjs). Both runs must be green: 0 differences from the corpus's own expectations.
#   scripts/hits-corpus/run.sh            both
#   scripts/hits-corpus/run.sh one|split  one of them
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
cd "$pkg"
modes=("$@")
if [ ${#modes[@]} -eq 0 ]; then modes=(one split); fi
for m in "${modes[@]}"; do
  echo "== hits: $m"
  HITS="$m" pnpm exec vitest run --config scripts/hits-corpus/vitest.config.mjs
done
