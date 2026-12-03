// The release's reuse decision as a table, part of `pnpm check`: one hit, and a miss for each way the proof can fall
// short or the answers can go wrong. Canned answers only; the last test builds a small git repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { decide, decideRun, gather, outcome } from "./release-reuse.mjs";

const SHA = "a".repeat(40);
const TREE = "b".repeat(40);
const HEAD = "c".repeat(40);
const NOW = Date.parse("2026-12-03T12:00:00Z");
const hoursAgo = (h) => new Date(NOW - h * 3600_000).toISOString();

const ctx = (over = {}) => ({
  event: "push",
  ref: "refs/heads/main",
  attempt: "1",
  sha: SHA,
  head: SHA,
  tree: TREE,
  repo: "owner/repo",
  repoId: "42",
  now: NOW,
  ...over,
});
const artifact = (over = {}) => ({
  id: 9,
  name: `tested-tree-${TREE}`,
  expired: false,
  created_at: hoursAgo(1),
  workflow_run: { id: 100, head_sha: HEAD },
  ...over,
});
const run = (over = {}) => ({
  id: 100,
  path: ".github/workflows/ci.yml",
  event: "pull_request",
  status: "completed",
  conclusion: "success",
  head_sha: HEAD,
  created_at: hoursAgo(1.5),
  repository: { id: 42 },
  head_repository: { id: 42 },
  ...over,
});
const record = (a = {}, r = {}, headRuns) => {
  const theRun = run(r);
  return { artifact: artifact(a), run: theRun, headRuns: headRuns ?? [theRun] };
};
const hit = (c, recs) => decide(c, recs).hit;
const missBecause = (c, recs, pattern) => {
  const d = decide(c, recs);
  assert.equal(d.hit, false, `expected a miss, got: ${d.reason}`);
  assert.match(d.reason, pattern);
};

test("a hit: the tree's record, under a day old, from the newest green same-repo CI pull-request run of its head", () => {
  const d = decide(ctx(), [record()]);
  assert.deepEqual(d, { hit: true, reason: `CI run 100 passed both check jobs on tree ${TREE}` });
  // A path GitHub reports with a ref suffix is the same file.
  assert.equal(hit(ctx(), [record({}, { path: ".github/workflows/ci.yml@refs/pull/7/merge" })]), true);
});

test("the run itself: only a first-attempt push to main can hit", () => {
  missBecause(ctx({ event: "workflow_dispatch" }), [record()], /workflow_dispatch, not a push/);
  missBecause(ctx({ event: "pull_request" }), [record()], /not a push/);
  missBecause(ctx({ ref: "refs/heads/live" }), [record()], /not main/);
  missBecause(ctx({ attempt: "2" }), [record()], /re-run never reuses/);
  missBecause(ctx({ attempt: undefined }), [record()], /attempt unknown/);
  missBecause(ctx({ head: HEAD }), [record()], /checked-out commit .* is not the run's commit/);
  missBecause(ctx({ sha: "main" }), [record()], /not a commit id/);
  missBecause(ctx({ tree: "" }), [record()], /not a tree id/);
  missBecause(ctx({ repo: "a/b/../c" }), [record()], /repository name/);
  missBecause(ctx({ repoId: "" }), [record()], /repository id/);
});

test("the record: this tree's, not expired, under 24 hours, naming its run", () => {
  missBecause(ctx(), [], /no CI record of tree/);
  missBecause(ctx(), undefined, /no CI record/);
  // A tree that differs by one byte has another id, so another record name.
  missBecause(ctx({ tree: `${"b".repeat(39)}c` }), [record()], /not this tree's/);
  missBecause(ctx(), [record({ expired: true })], /expired/);
  missBecause(ctx(), [record({ created_at: hoursAgo(24) })], /24 hours old/);
  missBecause(ctx(), [record({ created_at: hoursAgo(-1) })], /in the future/);
  missBecause(ctx(), [record({ created_at: "yesterday" })], /no readable time/);
  missBecause(ctx(), [record({ workflow_run: null })], /names no run/);
  missBecause(ctx(), [{ artifact: "<html>" }], /does not parse/);
  missBecause(ctx(), [{ artifact: artifact(), run: null }], /could not be read/);
  missBecause(ctx(), [record({}, { id: 101 })], /answered as another run/);
});

test("the run that made it: ci.yml, a same-repo pull request, completed with success", () => {
  missBecause(ctx(), [record({}, { path: ".github/workflows/release.yml" })], /not \.github\/workflows\/ci\.yml/);
  missBecause(ctx(), [record({}, { path: null })], /not \.github\/workflows\/ci\.yml/);
  missBecause(ctx(), [record({}, { event: "workflow_dispatch" })], /not a pull request/);
  missBecause(ctx(), [record({}, { event: "push" })], /not a pull request/);
  missBecause(ctx(), [record({}, { head_repository: { id: 7 } })], /fork/);
  missBecause(ctx(), [record({}, { head_repository: null })], /fork/);
  missBecause(ctx(), [record({}, { repository: { id: 7 } })], /another repository/);
  missBecause(ctx(), [record({}, { status: "in_progress", conclusion: null })], /not completed/);
  for (const c of ["failure", "cancelled", "skipped", "neutral", "timed_out", null]) {
    missBecause(ctx(), [record({}, { conclusion: c })], /concluded/);
  }
  missBecause(ctx(), [record({}, { head_sha: "" })], /no head commit/);
});

test("only the newest CI run of the head counts", () => {
  const green = run();
  for (const status of [
    { conclusion: "failure" },
    { status: "in_progress", conclusion: null },
    { conclusion: "success" },
  ]) {
    const newer = run({ id: 120, created_at: hoursAgo(0.5), ...status });
    missBecause(ctx(), [record({}, {}, [newer, green])], /not the newest CI run .* \(run 120 is\)/);
  }
  // Same time: the higher id is the newer.
  missBecause(ctx(), [record({}, {}, [green, run({ id: 101 })])], /run 101 is/);
  missBecause(ctx(), [record({}, {}, [])], /could not be listed/);
  missBecause(ctx(), [{ artifact: artifact(), run: green, headRuns: null }], /could not be listed/);
  missBecause(ctx(), [record({}, {}, [{ id: "x" }])], /do not parse/);
});

test("several records of one tree: any one that proves it is a hit, and all must fail for a miss", () => {
  const redNewest = record({ id: 10, created_at: hoursAgo(0.2), workflow_run: { id: 200 } }, { id: 200, conclusion: "failure" });
  assert.equal(hit(ctx(), [redNewest, record()]), true);
  // The only green run is not the newest of its head: a miss, with each record's reason.
  const greenOld = record({}, {}, [run({ id: 130, created_at: hoursAgo(0.1), conclusion: "failure" }), run()]);
  missBecause(ctx(), [redNewest, greenOld], /concluded failure; run 100 is not the newest/);
});

test("only mode act lets a hit skip the check; report, a typo or no mode never skips", () => {
  assert.deepEqual(outcome("report", true), { mode: "report", skip: false });
  for (const m of [undefined, "", "ACT", "act ", "true", "skip"]) {
    assert.deepEqual(outcome(m, true), { mode: "report", skip: false }, `mode ${String(m)}`);
  }
  assert.deepEqual(outcome("act", false), { mode: "act", skip: false });
  assert.deepEqual(outcome("act", "true"), { mode: "act", skip: false });
  assert.deepEqual(outcome("act", true), { mode: "act", skip: true });
});

/** A fake API over canned answers by path prefix; a function answer is called (it may throw). */
const fakeApi = (answers) => {
  const calls = [];
  const api = async (path) => {
    calls.push(path);
    const key = Object.keys(answers).find((k) => path.startsWith(k));
    if (key === undefined) throw new Error(`unexpected call ${path}`);
    const a = answers[key];
    return typeof a === "function" ? a() : structuredClone(a);
  };
  return { api, calls };
};
const ARTIFACTS = `/repos/owner/repo/actions/artifacts?name=tested-tree-${TREE}`;
const RUN = "/repos/owner/repo/actions/runs/100";
const HEAD_RUNS = `/repos/owner/repo/actions/workflows/ci.yml/runs?head_sha=${HEAD}`;
const good = { [ARTIFACTS]: { artifacts: [artifact()] }, [RUN]: run(), [HEAD_RUNS]: { workflow_runs: [run()] } };

test("through the API: the good answers hit, with three calls", async () => {
  const { api, calls } = fakeApi(good);
  const d = await decideRun(ctx(), api);
  assert.equal(d.hit, true, d.reason);
  assert.equal(calls.length, 3);
  assert.match(calls[0], /per_page=100/);
  assert.match(calls[2], /event=pull_request&per_page=100/);
});

test("through the API: a run that can't reuse makes no call", async () => {
  const { api, calls } = fakeApi(good);
  assert.equal((await decideRun(ctx({ attempt: "2" }), api)).hit, false);
  assert.equal(calls.length, 0);
});

test("through the API: every error, timeout, empty, null or HTML answer is a miss, never a throw", async () => {
  const boom = () => {
    throw new Error("answered 502");
  };
  const timeout = () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  };
  for (const key of [ARTIFACTS, RUN, HEAD_RUNS]) {
    for (const bad of [boom, timeout, null, "", "<html>Unicorn</html>", [], {}, { artifacts: "x", workflow_runs: 5 }]) {
      const { api } = fakeApi({ ...good, [key]: bad });
      const d = await decideRun(ctx(), api);
      assert.equal(d.hit, false, `${key} answering ${String(bad)} must miss`);
      assert.equal(typeof d.reason, "string");
    }
  }
  const { api } = fakeApi({ ...good, [ARTIFACTS]: { artifacts: [] } });
  assert.match((await decideRun(ctx(), api)).reason, /no CI record/);
});

test("through the API: an expired record costs no further call", async () => {
  const { api, calls } = fakeApi({ ...good, [ARTIFACTS]: { artifacts: [artifact({ expired: true })] } });
  const records = await gather(ctx(), api);
  assert.equal(calls.length, 1);
  missBecause(ctx(), records, /expired/);
});

// A record names the tree CI had on disk. Here CI tested the trial merge, which differs from the tree a rebase lands:
// main has a change X; the branch carries a pick of X and its undo. The trial merge keeps X; the rebase drops the
// pick (already on main) and applies the undo. So the landed tree has no record, and a record of the trial tree does
// not match it.
const dir = mkdtempSync(join(tmpdir(), "release-reuse-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("a landed tree that CI did not test finds no record (trial merge against rebase)", () => {
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      cwd: dir,
      encoding: "utf8",
    }).trim();
  const put = (text) => writeFileSync(join(dir, "f"), text);
  git("init", "-q", "--initial-branch=main");
  put("0\n");
  git("add", "f");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "release");
  git("checkout", "-q", "main");
  put("X\n");
  git("commit", "-qam", "X");
  git("checkout", "-q", "release");
  put("X\n");
  git("commit", "-qam", "X, picked");
  put("0\n");
  git("commit", "-qam", "undo X");
  const headTree = git("rev-parse", "HEAD^{tree}");
  git("checkout", "-q", "--detach", "main");
  git("merge", "-q", "--no-edit", "release");
  const trialTree = git("rev-parse", "HEAD^{tree}");
  git("checkout", "-q", "release");
  git("rebase", "-q", "main");
  const landedTree = git("rev-parse", "HEAD^{tree}");

  assert.notEqual(trialTree, landedTree);
  assert.equal(landedTree, headTree);
  const trialRecord = record({ name: `tested-tree-${trialTree}` });
  missBecause(ctx({ tree: landedTree }), [trialRecord], /not this tree's/);
});
