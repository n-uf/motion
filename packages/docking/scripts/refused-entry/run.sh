#!/usr/bin/env bash
# Records the frames the property "A refused place never strands a slow pointer" compares with the code before the rule
# "Refusal holds no lane shut" reached past a refused place: takes the base's packages/motion/src from git into
# packages/docking/.base-motion (removed again on exit) and runs record.mjs through vitest (its own config), which plays
# test/refused-entry-walks.ts on that model and writes test/fixtures/refused-entry-before.json.
#   scripts/refused-entry/run.sh [<base>]     the base defaults to e9bf2555 (the model as 26.12.13 has it)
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
pnpm exec vitest run --config scripts/refused-entry/vitest.config.mjs --silent=false
