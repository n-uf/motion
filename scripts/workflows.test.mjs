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
