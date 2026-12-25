// nuf.yaml read against what CI runs, part of `pnpm check`: the remote check sets leave out nothing the repository's own
// checks cover. Docking's sweep files are dealt to the `docking-sweep-*` sets by hand (by time; vitest's `--shard` deals
// by hash), so a file added to `SWEEP_FILES` and to no set would run nowhere there, and the run would still be green. The
// mutant scripts are dealt by hand too, the slowest by mutant number.
// Line-level reading, no YAML parser: the file is ours and plainly laid out (sets at two spaces, steps at four).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

/**
 * The check sets of nuf.yaml: name → its lines after the header. They end where the next top-level key begins (the first
 * line that is not indented and no comment): what follows is no part of the last set, and its own keys are no sets.
 */
function sets(text) {
  const out = new Map();
  let lines = null;
  for (const line of text.slice(text.indexOf("\nchecks:\n") + 1).split("\n").slice(1)) {
    if (/^[A-Za-z0-9_-]+:/.test(line)) break;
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

test("the reader takes the sets under `checks:` and stops at the next top-level key", () => {
  const read = sets("version: 1\nchecks:\n  one:\n    - install\n# a comment ends nothing\n  two:\n    - name: two\n\nlimits:\n  three:\n    - timeout\n");
  assert.deepEqual([...read.keys()], ["one", "two"]);
  assert.equal(read.get("two").trimEnd(), "    - name: two");
});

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

/** The mutant scripts of a package, by file name. */
const mutantScripts = (pkg) => readdirSync(join(root, `packages/${pkg}/scripts`)).filter((f) => f.endsWith("-mutants.mjs"));

test("nuf.yaml: every docking mutant is in exactly one mutants-docking set: its script whole, or dealt by number", () => {
  const dealt = [...checks].filter(([name]) => /^mutants-docking-\d+$/.test(name));
  assert.deepEqual(dealt.map(([name]) => name), dealt.map((_, i) => `mutants-docking-${i + 1}`));
  /** Script → the mutant numbers its sets run, or null where a set runs it whole. */
  const runs = new Map();
  for (const [name, body] of dealt) {
    assert.match(body, /timeout: 16m/, name);
    assert.match(body, /proving: true/, name);
    const list = /for s in (.+?); do .*node scripts\/\$s; done\)/.exec(body)?.[1];
    assert.ok(list, `${name}: its scripts not found`);
    for (const [, quoted, bare] of list.matchAll(/"([^"]+)"|(\S+)/g)) {
      const [script, ...numbers] = (quoted ?? bare).split(" ");
      const before = runs.get(script);
      assert.ok(before !== null && !(before && numbers.length === 0), `${script} is whole in one set and in another too`);
      runs.set(script, numbers.length === 0 ? null : [...(before ?? []), ...numbers.map(Number)]);
    }
  }
  assert.deepEqual([...runs.keys()].sort(), mutantScripts("docking").sort());
  for (const [script, numbers] of runs) {
    if (numbers === null) continue;
    const all = [...read(`packages/docking/scripts/${script}`).matchAll(/\bn: (\d+),/g)].map((m) => Number(m[1]));
    assert.ok(all.length > 0, script);
    assert.deepEqual(numbers.sort((a, b) => a - b), all.sort((a, b) => a - b), `${script}: a mutant in no set, or in two`);
  }
});

test("nuf.yaml: the mutants-<n> sets run every motion and placement mutant script, each once", () => {
  const mutants = [...checks].filter(([name]) => /^mutants-\d+$/.test(name));
  assert.ok(mutants.length >= 2);
  assert.deepEqual(mutants.map(([name]) => name), mutants.map((_, i) => `mutants-${i + 1}`));
  const [[, first], ...rest] = mutants;
  assert.match(first, /for f in packages\/motion\/scripts\/\*-mutants\.mjs packages\/placement\/scripts\/\*-mutants\.mjs; do/);
  const skipped = [...first.matchAll(/case "\$f" in (\S+)\) continue/g)].flatMap((m) => m[1].split("|")).map((p) => p.replace("*/", ""));
  assert.ok(skipped.length > 0);
  assert.equal(new Set(skipped).size, skipped.length, "mutants-1 skips a script twice");
  const named = rest.flatMap(([name, body]) => {
    const list = /cd packages\/placement && for s in (.+?); do .*node scripts\/\$s; done\)/.exec(body)?.[1];
    assert.ok(list, `${name}: its scripts not found`);
    return list.trim().split(/\s+/);
  });
  assert.deepEqual([...named].sort(), [...skipped].sort(), "a placement mutant script is in no set, or in two");
  for (const script of skipped) assert.ok(mutantScripts("placement").includes(script) && !mutantScripts("motion").includes(script), script);
  for (const [name, body] of mutants) {
    assert.match(body, /^ {4}- install$/m, name);
    assert.match(body, /timeout: 16m\n {6}proving: true/, name);
  }
});

test("nuf.yaml: site runs every site step CI runs", () => {
  const steps = read(".github/workflows/ci.yml").match(/pnpm --filter motion-web \w+/g);
  assert.ok(steps && steps.length > 0);
  const site = checks.get("site");
  assert.deepEqual(site.match(/pnpm --filter motion-web \w+/g), steps);
  assert.match(site, /timeout: 5m/);
  assert.match(site, /proving: true/);
});
