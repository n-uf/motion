#!/usr/bin/env bash
# Before and after for givesWayLast (sweep.mjs): takes the base's packages/docking/src from git into
# packages/docking/.base-src (removed again on exit) and runs sweep.mjs through vitest (its own config), which loads
# both sources as they are.
#   scripts/gives-way-last/run.sh [<base>]     the base defaults to b015dca8 (release 26.12.12)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
repo="$(cd "$pkg/../.." && pwd)"
rev="${1:-b015dca8}"
tmp="$(mktemp -d)"
cleanup() { rm -rf "$pkg/.base-src" "$tmp"; }
trap cleanup EXIT
git -C "$repo" archive "$rev" packages/docking/src | tar -x -C "$tmp"
mv "$tmp/packages/docking/src" "$pkg/.base-src"
cd "$pkg"
pnpm exec vitest run --config scripts/gives-way-last/vitest.config.mjs --silent=false
