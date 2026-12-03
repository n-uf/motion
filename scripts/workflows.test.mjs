// The workflow files read as data, part of `pnpm check`: the rules release.yml and ci.yml keep, so an edit that breaks
// one fails here before it reaches a release. Line-level reading, no YAML parser: the files are ours and plainly laid
// out (two-space indents, jobs at two, steps at six).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, ".github/workflows", name), "utf8");

/** The lines of job `id` (its header line included), up to the next job or the end. */
function job(text, id) {
  const lines = text.split("\n");
  const start = lines.indexOf(`  ${id}:`);
  assert.notEqual(start, -1, `job ${id} not found`);
  let end = start + 1;
  while (end < lines.length && !/^ {2}\S/.test(lines[end]) && !/^\S/.test(lines[end])) end++;
  return lines.slice(start, end).join("\n");
}

/** The steps of a job block, each as its own text (from its `- ` line to the next). */
function steps(block) {
  const out = [];
  for (const line of block.split("\n")) {
    if (/^ {6}- /.test(line)) out.push(line);
    else if (out.length > 0 && (/^ {7,}\S/.test(line) || line.trim() === "")) out[out.length - 1] += `\n${line}`;
  }
  return out;
}

const checkouts = (text) => steps(text).filter((s) => /uses: actions\/checkout@/.test(s));

test("release.yml: every checkout names the run's own commit", () => {
  const text = read("release.yml");
  const all = ["verify", "publish"].flatMap((id) => checkouts(job(text, id)));
  assert.equal(all.length, 2, "one checkout in verify, one in publish (run once per package)");
  // No checkout anywhere else in the file (a new job's would escape the loop below).
  assert.equal(text.match(/uses: actions\/checkout@/g)?.length, all.length);
  for (const step of all) assert.match(step, /\n {10}ref: \$\{\{ github\.sha \}\}\n/);
  assert.doesNotMatch(text, /ref: main/);
});

test("release.yml verify: the reuse decision first, reporting only, and one condition over setup, install and check", () => {
  const block = job(read("release.yml"), "verify");
  assert.match(block, /\n {4}permissions:\n {6}contents: read\n {6}actions: read[^\n]*\n {4}steps:/);
  const s = steps(block);
  const names = s.map((x) => (/uses: ([\w-]+\/[\w-]+)@/.exec(x) ?? /name: (.+)/.exec(x))[1]);
  assert.deepEqual(names, [
    "actions/checkout",
    "Did CI already check this tree",
    "One version for the three packages",
    "pnpm/action-setup",
    "actions/setup-node",
    "Install",
    "Check types, test, build the package",
  ]);
  const reuse = s[1];
  assert.match(reuse, /\n {8}id: reuse\n/);
  assert.match(reuse, /\n {8}continue-on-error: true\n/);
  assert.match(reuse, /\n {8}timeout-minutes: 2\n/);
  assert.match(reuse, /\n {10}REUSE_MODE: report\n/, "report only until the switch is flipped (see the header)");
  assert.match(reuse, /\n {8}run: node scripts\/release-reuse\.mjs\n/);
  assert.doesNotMatch(s[2], /\n {8}if:/, "the version check always runs");
  for (const gated of s.slice(3)) assert.match(gated, /\n {8}if: steps\.reuse\.outputs\.skip != 'true'\n/);
  assert.match(s[6], /\n {8}run: pnpm check\n/);
});

test("release.yml publish: needs, environment and rights as they were", () => {
  const block = job(read("release.yml"), "publish");
  assert.match(block, /\n {4}needs: verify\n/);
  assert.match(block, /\n {4}environment: npm\n/);
  assert.match(
    block,
    /\n {4}permissions:\n {6}contents: write\n {6}packages: write\n {6}id-token: write[^\n]*\n {4}env:\n/,
  );
  assert.match(block, /\n {6}max-parallel: 1\n/);
  assert.doesNotMatch(block, /steps\.reuse/, "publishing never depends on the reuse decision");
  // Only the downstream notice may fail without failing the release.
  assert.equal(block.match(/continue-on-error/g)?.length, 1);
});

test("ci.yml: each check job outputs the tree read right after its checkout, on the trial merge", () => {
  const text = read("ci.yml");
  for (const id of ["verify", "sweep"]) {
    const block = job(text, id);
    assert.match(block, /\n {4}outputs:\n {6}tree: \$\{\{ steps\.tree\.outputs\.tree \}\}\n/, `${id} outputs tree`);
    const s = steps(block);
    assert.match(s[0], /uses: actions\/checkout@/, `${id} starts with its checkout`);
    assert.doesNotMatch(s[0], /ref:/, `${id} checks out what the event gives (a PR's trial merge)`);
    assert.match(s[1], /id: tree\n/, `${id}'s second step reads the tree`);
    assert.match(s[1], /run: echo "tree=\$\(git rev-parse 'HEAD\^\{tree\}'\)" >> "\$GITHUB_OUTPUT"/);
  }
});

test("ci.yml: record needs both jobs, runs only when both passed on a PR, has no checkout, refuses a bad tree", () => {
  const block = job(read("ci.yml"), "record");
  assert.match(block, /\n {4}needs: \[verify, sweep\]\n/);
  assert.match(block, /\n {4}if: github\.event_name == 'pull_request'\n/);
  assert.doesNotMatch(block, /always\(\)|failure\(\)|cancelled\(\)|continue-on-error/);
  assert.doesNotMatch(block, /actions\/checkout@/);
  // The trees reach the shell through env, never pasted into the script.
  for (const s of steps(block).filter((x) => /\n {8}run: /.test(x))) {
    assert.doesNotMatch(s.slice(s.indexOf("run: ")), /\$\{\{/);
  }
  assert.match(block, /grep -qE '\^\[0-9a-f\]\{40\}\$'/);
  assert.match(block, /\[ "\$VERIFY_TREE" != "\$SWEEP_TREE" \]/);
  const upload = steps(block).find((s) => /actions\/upload-artifact@[0-9a-f]{40} /.test(s));
  assert.ok(upload, "the upload action is pinned by commit");
  assert.match(upload, /name: tested-tree-\$\{\{ needs\.verify\.outputs\.tree \}\}\n/);
  assert.match(upload, /retention-days: 1\n/);
  assert.match(upload, /overwrite: true\n/);
});

test("ci.yml: the two check jobs run the whole `check` script, unweakened", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const parts = pkg.scripts.check.split(" && ");
  assert.deepEqual(parts, ["pnpm check:quick", "pnpm --filter @n-uf/docking test:sweep"]);
  const text = read("ci.yml");
  const runs = ["verify", "sweep"].flatMap((id) => {
    const block = job(text, id);
    assert.doesNotMatch(block, /continue-on-error/, `${id}: no continue-on-error`);
    for (const s of steps(block)) assert.doesNotMatch(s, /^ {8}if:/m, `${id}: no step-level if`);
    return [...block.matchAll(/^ {8}run: (.+)$/gm)].map((m) => m[1]);
  });
  for (const part of parts) assert.ok(runs.includes(part), `CI runs "${part}"`);
});
