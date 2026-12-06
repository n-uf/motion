#!/usr/bin/env bash
# Records the frames the clause "two lanes" of "A refused place never strands a slow pointer" compares with the model
# before the rule "Refusal holds no lane shut" reached past a refused place: takes the base's packages/motion/src from
# git into packages/motion/.base-motion (removed again on exit) and runs record.mjs through vitest (its own config),
# which plays test/refused-corner-walks.ts on that model and writes test/fixtures/refused-corner-before.json.
#   scripts/refused-corner/run.sh [<base>]     the base defaults to e9bf2555 (the model as 26.12.13 has it)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
repo="$(cd "$pkg/../.." && pwd)"
rev="${1:-e9bf2555}"
cleanup() { rm -rf "$pkg/.base-motion"; }
trap cleanup EXIT
rm -rf "$pkg/.base-motion"
mkdir -p "$pkg/.base-motion"
git -C "$repo" archive "$rev" packages/motion/src | tar -x -C "$pkg/.base-motion"
cd "$pkg"
pnpm exec vitest run --config scripts/refused-corner/vitest.config.mjs --silent=false
