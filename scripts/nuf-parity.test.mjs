// nuf.yaml read against what CI runs, part of `pnpm check`: the remote check sets leave out nothing the repository's own
// checks cover. Docking's sweep files are dealt to the `docking-sweep-*` sets by hand (by time; vitest's `--shard` deals
// by hash), so a file added to `SWEEP_FILES` and to no set would run nowhere there, and the run would still be green.
// Line-level reading, no YAML parser: the file is ours and plainly laid out (sets at two spaces, steps at four).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

/** The check sets of nuf.yaml: name → its lines after the header. */
function sets(text) {
  const out = new Map();
  let lines = null;
  for (const line of text.slice(text.indexOf("\nchecks:\n") + 1).split("\n").slice(1)) {
    const name = /^ {2}([\w-]+):$/.exec(line)?.[1];
    if (name) out.set(name, (lines = []));
    else lines?.push(line);
  }
  return new Map([...out].map(([name, body]) => [name, body.join("\n")]));
}

/** The sweep files of docking's vitest config, as listed there. */
function sweepFiles(text) {
  const list = /\nconst SWEEP_FILES = \[\n([\s\S]*?)\n\];/.exec(text);
  assert.ok(list, "SWEEP_FILES not found in docking's vitest.config.ts");
  return [...list[1].matchAll(/^ {2}"([^"]+)",$/gm)].map((m) => m[1]);
}

const checks = sets(read("nuf.yaml"));
const files = sweepFiles(read("packages/docking/vitest.config.ts"));
const shards = [...checks].filter(([name]) => name.startsWith("docking-sweep-"));

test("nuf.yaml: every sweep file is in exactly one docking-sweep set, and the sets name nothing else", () => {
  assert.ok(files.length > 0 && shards.length > 0);
  const listed = shards.flatMap(([, body]) => body.match(/\btest\/[\w./-]+\.test\.ts\b/g) ?? []);
  assert.deepEqual([...listed].sort(), [...files].sort());
  assert.equal(new Set(files).size, files.length, "SWEEP_FILES lists a file twice");
  for (const f of files) assert.ok(existsSync(join(root, "packages/docking", f)), `${f} is listed and not there`);
});

test("nuf.yaml: each docking-sweep set runs its files as the sweep does, as a proof, within the step limit", () => {
  assert.deepEqual(shards.map(([name]) => name), shards.map((_, i) => `docking-sweep-${i + 1}`));
  for (const [name, body] of shards) {
    assert.match(body, /^ {4}- install$/m, name);
    assert.match(body, /DOCKING_RUN=sweep pnpm --filter @n-uf\/docking exec vitest run test\//, name);
    assert.doesNotMatch(body, /--shard|--passWithNoTests|\|\|/, name);
    assert.match(body, /timeout: 16m/, name);
    assert.match(body, /proving: true/, name);
  }
});

test("nuf.yaml: the docking-quick sets are all the shards of the other tests", () => {
  const quick = [...checks].filter(([name]) => name.startsWith("docking-quick-"));
  assert.ok(quick.length > 0);
  quick.forEach(([name, body], i) => {
    assert.equal(name, `docking-quick-${i + 1}`);
    assert.match(body, new RegExp(`DOCKING_RUN=rest pnpm --filter @n-uf/docking exec vitest run --shard=${i + 1}/${quick.length}"`), name);
  });
});

test("nuf.yaml: check-quick-core runs every step of check:quick but docking's tests, which have their own sets", () => {
  const steps = JSON.parse(read("package.json")).scripts["check:quick"].split(" && ");
  const core = checks.get("check-quick-core");
  const docking = "pnpm --filter @n-uf/docking check:quick";
  assert.ok(steps.includes(docking));
  const expected = steps.flatMap((s) => (s === docking ? ["pnpm --filter @n-uf/docking typecheck", "pnpm --filter @n-uf/docking build"] : [s]));
  assert.deepEqual(/"unset LIVE_LIBS && (.+)"/.exec(core)[1].split(" && "), expected);
});

test("nuf.yaml: site runs every site step CI runs", () => {
  const steps = read(".github/workflows/ci.yml").match(/pnpm --filter motion-web \w+/g);
  assert.ok(steps && steps.length > 0);
  const site = checks.get("site");
  assert.deepEqual(site.match(/pnpm --filter motion-web \w+/g), steps);
  assert.match(site, /timeout: 5m/);
  assert.match(site, /proving: true/);
});
