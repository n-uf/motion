#!/usr/bin/env node
// The version ranges of our own packages, part of `pnpm check`. The `@n-uf/*` packages share a calendar version
// (`YY.M.R`), where the first number is the year: `^26.12.21` stops matching on 1 January, and `~` a month later, for no
// change in the code. So a dependency, dev, peer or optional one on an `@n-uf/*` package, in any `packages/*` or `apps/*`
// manifest, is one of: an exact `YY.M.R`, `workspace:*` (published as the exact version), or `>=YY.M.R`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

/** An exact `YY.M.R`, or `>=` one. */
const CALVER = /^(?:>=)?\d{2}\.(?:[1-9]|1[0-2])\.(?:0|[1-9]\d*)$/;

/** Whether a range may stand on an `@n-uf/*` package. */
export const allowed = (range) => range === "workspace:*" || CALVER.test(range);

/** The ranges of one manifest that may not stand, as `<section> <package>: <range>`. */
export function badRanges(pkg) {
  return SECTIONS.flatMap((section) =>
    Object.entries(pkg[section] ?? {})
      .filter(([name, range]) => name.startsWith("@n-uf/") && !allowed(range))
      .map(([name, range]) => `${section} ${name}: ${range}`),
  );
}

/** The workspace's manifests under `root`, as repository paths. */
export function manifests(root) {
  return ["packages", "apps"]
    .flatMap((group) => (existsSync(join(root, group)) ? readdirSync(join(root, group)).map((dir) => `${group}/${dir}/package.json`) : []))
    .filter((path) => existsSync(join(root, path)))
    .sort();
}

/** Run the check over `root`: the exit code and what to print. */
export function run(root) {
  const paths = manifests(root);
  if (paths.length === 0) return { code: 1, text: `calver ranges: no manifest under ${root}` };
  const bad = paths.flatMap((path) => badRanges(JSON.parse(readFileSync(join(root, path), "utf8"))).map((b) => `${path}: ${b}`));
  if (bad.length > 0) return { code: 1, text: `calver ranges: an @n-uf/* range is an exact YY.M.R, workspace:* or >=YY.M.R:\n  ${bad.join("\n  ")}` };
  return { code: 0, text: `calver ranges: ok (${paths.length} manifests)` };
}

// Run as the check (imported, it only lends its functions to its test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, text } = run(ROOT);
  (code === 0 ? console.log : console.error)(text);
  process.exit(code);
}
