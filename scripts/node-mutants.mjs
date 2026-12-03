/**
 * Red controls for `node --test` files, as scripts/mutants.mjs runs them for vitest: each mutant breaks one part of a
 * rule, and a named assertion has to fail on it. The patches are made as the modules load (scripts/ts-hooks.mjs, which
 * the test file registers), so a run can't leave one behind, and a patch whose text isn't in its file exactly once is an
 * error, not a pass.
 *
 * A folder keeps its list in a script of its own (`scripts/<rule>-mutants.mjs`) and hands it here:
 *
 *   node scripts/<rule>-mutants.mjs            every mutant (from the folder the list names)
 *   node scripts/<rule>-mutants.mjs 2 5        these
 *   node scripts/<rule>-mutants.mjs control    none: the named test files as they are, all green
 *
 * A mutant has the shape scripts/mutants.mjs takes: `{ n, what, patches: [[file, from, to], …], by: [testFile,
 * /what its failure says/, /its test/?], equivalent? }`, files relative to `folder`. A failure kills only when the
 * output says what `by` names (an assertion's message, and the test's name when given). An `equivalent` mutant runs
 * only when asked by number. Exits 1 when one survives, isn't applied, or falls to something other than what it names.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";

function runTest(folder, file, patches) {
  const env = { ...process.env };
  if (patches.length > 0) env.NODE_MUTANT_PATCHES = JSON.stringify(patches.map(([f, from, to]) => [resolve(folder, f), from, to]));
  else delete env.NODE_MUTANT_PATCHES;
  // In one process, so the hooks' notes on stderr reach this run (a test file's own process keeps them).
  const r = spawnSync(process.execPath, ["--test", "--test-isolation=none", "--test-reporter=spec", file], { cwd: folder, env, encoding: "utf8" });
  return { code: r.status, output: `${r.stdout}\n${r.stderr}`, applied: (r.stderr.match(/^red-control patch applied: /gm) ?? []).length };
}

/** The first failure's message (an assertion's, else any error's, else the failing test's line) */
function firstFailure(output) {
  const lines = output.split("\n");
  const line = [/AssertionError/, /Error\b/, /✖/].map((re) => lines.find((l) => re.test(l))).find(Boolean);
  return line?.trim().slice(0, 200) ?? "(no failure line)";
}

export function runNodeMutants({ folder, mutants, argv = process.argv.slice(2) }) {
  let bad = 0;
  if (argv[0] === "control") {
    for (const file of new Set(mutants.map((m) => m.by[0]))) {
      const r = runTest(folder, file, []);
      if (r.code !== 0) bad++;
      console.log(r.code === 0 ? `control: ${file} green` : `control: ${file} failed: ${firstFailure(r.output)}`);
    }
  } else {
    for (const m of mutants.filter((x) => (argv.length === 0 && !x.equivalent) || argv.includes(String(x.n)))) {
      const [file, says, test] = m.by;
      const r = runTest(folder, file, m.patches);
      let verdict;
      if (r.applied !== m.patches.length || /red-control patch: /.test(r.output)) verdict = `not applied (${r.applied} of ${m.patches.length})`;
      else if (r.code === 0) verdict = "survived";
      else if (says.test(r.output) && (!test || test.test(r.output))) verdict = "killed";
      else verdict = `fell to something else: ${firstFailure(r.output)}`;
      if (verdict !== "killed") bad++;
      console.log(`${m.n}\t${verdict}\t${m.what}`);
    }
    console.log(bad ? `${bad} not killed as named` : "all killed as named");
  }
  process.exitCode = bad ? 1 : 0;
}
