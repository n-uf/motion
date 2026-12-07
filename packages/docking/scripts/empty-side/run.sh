#!/usr/bin/env bash
# Records 26.12.13's side of "An empty side docks as in 26.12.13" (record.mjs): takes the base's packages/docking/src
# from git into packages/docking/.base-src (removed again on exit) and runs record.mjs through vitest (its own config),
# which writes test/fixtures/empty-side-base.json.
#   scripts/empty-side/run.sh [<base>]     the base defaults to v26.12.13
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
repo="$(cd "$pkg/../.." && pwd)"
rev="${1:-v26.12.13}"
tmp="$(mktemp -d)"
cleanup() { rm -rf "$pkg/.base-src" "$tmp"; }
trap cleanup EXIT
rm -rf "$pkg/.base-src"
git -C "$repo" archive "$rev" packages/docking/src | tar -x -C "$tmp"
mv "$tmp/packages/docking/src" "$pkg/.base-src"
cd "$pkg"
EMPTY_SIDE_BASE="$rev" pnpm exec vitest run --config scripts/empty-side/vitest.config.mjs --silent=false
