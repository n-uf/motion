#!/usr/bin/env bash
# Records 26.12.13's side of "a new column's lane is hit on its line" (record.mjs): takes the base's packages/docking/src
# from git into packages/docking/.base-src (removed again on exit) and runs record.mjs through vitest (its own config),
# which writes test/fixtures/new-column-hit-base.json.
#   scripts/new-column-hit/run.sh [<base>]     the base defaults to 7e1ccbab (release 26.12.13)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
repo="$(cd "$pkg/../.." && pwd)"
rev="${1:-7e1ccbab}"
tmp="$(mktemp -d)"
cleanup() { rm -rf "$pkg/.base-src" "$tmp"; }
trap cleanup EXIT
rm -rf "$pkg/.base-src"
git -C "$repo" archive "$rev" packages/docking/src | tar -x -C "$tmp"
mv "$tmp/packages/docking/src" "$pkg/.base-src"
cd "$pkg"
pnpm exec vitest run --config scripts/new-column-hit/vitest.config.mjs --silent=false
