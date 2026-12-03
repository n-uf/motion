#!/usr/bin/env node
// Did CI already check the exact tree this release run is about to publish? Run by release.yml's `verify` right after
// its checkout, on the runner's own Node, before any setup: built-in modules only.
//
// CI (ci.yml) leaves a record when both its check jobs passed on one tree: an artifact named `tested-tree-<tree>`. A
// hit needs all of:
// - this run is a push to main, on its first attempt (a re-run never hits, so one click gets the full check);
// - the checked-out commit is the run's own, and its tree is read by git here, not asked from an API;
// - a record of that tree, not expired, made less than 24 hours ago;
// - made by a run of ci.yml, on a pull request from this repository, that completed with success;
// - and that run is the newest ci.yml pull-request run of its head commit.
// Anything else is a miss, and so is every doubt: an API error, a timeout, an answer that does not parse.
//
// REUSE_MODE `report` (the default) only prints the decision: `skip` is never true. `act` lets a hit skip the check.
// The step outputs `hit` and `skip`, and writes the decision and the raw fields it read to the job summary. It never
// fails: whatever happens, it ends with exit code 0 (and the workflow step also has continue-on-error).
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const CI_PATH = ".github/workflows/ci.yml";
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How far in the future a record's time may be (clocks differ a little), before it counts as a doubt. */
const SKEW_MS = 5 * 60 * 1000;
const CALL_MS = 20_000;
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const time = (v) => (typeof v === "string" ? Date.parse(v) : NaN);

/**
 * Why this run can't reuse CI whatever the records say, or null.
 * @param {{event?: string, ref?: string, attempt?: string, sha?: string, head?: string, tree?: string, repo?: string, repoId?: string}} ctx
 */
export function contextMiss(ctx) {
  if (ctx.event !== "push") return `the event is ${ctx.event || "unknown"}, not a push`;
  if (ctx.ref !== "refs/heads/main") return `the ref is ${ctx.ref || "unknown"}, not main`;
  if (ctx.attempt !== "1") return `this is attempt ${ctx.attempt || "unknown"} of the run: a re-run never reuses CI`;
  if (!SHA.test(ctx.sha ?? "")) return "the run's commit is not a commit id";
  if (ctx.head !== ctx.sha) return `the checked-out commit ${ctx.head || "unknown"} is not the run's commit ${ctx.sha}`;
  if (!SHA.test(ctx.tree ?? "")) return "the checked-out tree is not a tree id";
  if (!REPO.test(ctx.repo ?? "")) return "the repository name is malformed";
  if (!/^[1-9]\d*$/.test(ctx.repoId ?? "")) return "the repository id is malformed";
  return null;
}

/**
 * Why one record does not prove the tree passed, or null when it does.
 * @param {{tree: string, repoId: string, now: number}} ctx
 * @param {{artifact?: unknown, run?: unknown, headRuns?: unknown}} rec
 */
export function recordMiss(ctx, rec) {
  const { artifact, run, headRuns } = rec;
  if (!isObj(artifact)) return "a record that does not parse";
  if (artifact.name !== `tested-tree-${ctx.tree}`) return `a record named ${String(artifact.name)}, not this tree's`;
  if (artifact.expired !== false) return "the record has expired";
  const made = time(artifact.created_at);
  if (Number.isNaN(made)) return "the record has no readable time";
  if (made > ctx.now + SKEW_MS) return "the record's time is in the future";
  if (ctx.now - made >= MAX_AGE_MS) return "the record is 24 hours old or older";
  const runId = isObj(artifact.workflow_run) ? artifact.workflow_run.id : undefined;
  if (!Number.isInteger(runId)) return "the record names no run";
  if (!isObj(run)) return `run ${runId} could not be read`;
  if (run.id !== runId) return `run ${runId} answered as another run`;
  const path = typeof run.path === "string" ? run.path.replace(/@.*$/, "") : "";
  if (path !== CI_PATH) return `run ${runId} is ${String(run.path)}, not ${CI_PATH}`;
  if (run.event !== "pull_request") return `run ${runId} ran on ${String(run.event)}, not a pull request`;
  const repoId = Number(ctx.repoId);
  if (!isObj(run.repository) || run.repository.id !== repoId) return `run ${runId} is another repository's`;
  if (!isObj(run.head_repository) || run.head_repository.id !== repoId) return `run ${runId} is a fork's pull request`;
  if (run.status !== "completed") return `run ${runId} is ${String(run.status)}, not completed`;
  if (run.conclusion !== "success") return `run ${runId} concluded ${String(run.conclusion)}`;
  if (!SHA.test(run.head_sha ?? "")) return `run ${runId} names no head commit`;
  if (!Array.isArray(headRuns) || headRuns.length === 0) return `the CI runs of ${run.head_sha} could not be listed`;
  let newest = null;
  for (const r of headRuns) {
    if (!isObj(r) || !Number.isInteger(r.id) || Number.isNaN(time(r.created_at))) {
      return `the CI runs of ${run.head_sha} do not parse`;
    }
    const later = newest === null || time(r.created_at) > time(newest.created_at);
    const tie = newest !== null && time(r.created_at) === time(newest.created_at) && r.id > newest.id;
    if (later || tie) newest = r;
  }
  if (newest.id !== runId) return `run ${runId} is not the newest CI run of ${run.head_sha} (run ${newest.id} is)`;
  return null;
}

/**
 * The decision: a hit when any record proves the tree passed.
 * @returns {{hit: boolean, reason: string}}
 */
export function decide(ctx, records) {
  const early = contextMiss(ctx);
  if (early) return { hit: false, reason: early };
  if (!Array.isArray(records) || records.length === 0) {
    return { hit: false, reason: `no CI record of tree ${ctx.tree}` };
  }
  const misses = [];
  for (const rec of records) {
    const why = recordMiss(ctx, rec);
    if (why === null) {
      const runId = rec.artifact.workflow_run.id;
      return { hit: true, reason: `CI run ${runId} passed both check jobs on tree ${ctx.tree}` };
    }
    misses.push(why);
  }
  return { hit: false, reason: misses.join("; ") };
}

/**
 * Reads the records of `ctx.tree` and what each needs, through `api(path)` (parsed JSON, or a throw).
 * Any API error, and a record list of the wrong shape, throws (the whole decision is then a miss); a run or run list
 * of the wrong shape is kept as it is, for `decide` to name.
 */
export async function gather(ctx, api) {
  const list = await api(`/repos/${ctx.repo}/actions/artifacts?name=tested-tree-${ctx.tree}&per_page=100`);
  if (!isObj(list) || !Array.isArray(list.artifacts)) throw new Error("the record list did not parse");
  const records = [];
  for (const artifact of list.artifacts) {
    // Expired, nameless or malformed ones cost no further call: decide() names them.
    if (!isObj(artifact) || artifact.expired !== false || !isObj(artifact.workflow_run)) {
      records.push({ artifact });
      continue;
    }
    const runId = artifact.workflow_run.id;
    if (!Number.isInteger(runId)) {
      records.push({ artifact });
      continue;
    }
    const run = await api(`/repos/${ctx.repo}/actions/runs/${runId}`);
    let headRuns;
    if (isObj(run) && SHA.test(run.head_sha ?? "")) {
      const r = await api(
        `/repos/${ctx.repo}/actions/workflows/ci.yml/runs?head_sha=${run.head_sha}&event=pull_request&per_page=100`,
      );
      headRuns = isObj(r) ? r.workflow_runs : undefined;
    }
    records.push({ artifact, run, headRuns });
  }
  return records;
}

/** A GitHub REST reader: parsed JSON, or a throw on any error, timeout or answer that is not JSON. */
export function githubApi(token, base = "https://api.github.com") {
  if (typeof fetch !== "function" || typeof AbortSignal?.timeout !== "function") {
    throw new Error(`this Node (${process.version}) has no fetch with a time limit`);
  }
  return async (path) => {
    const res = await fetch(base + path, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
      signal: AbortSignal.timeout(CALL_MS),
    });
    if (!res.ok) throw new Error(`${path.split("?")[0]} answered ${res.status}`);
    if (!(res.headers.get("content-type") ?? "").includes("json")) throw new Error(`${path.split("?")[0]} is not JSON`);
    return res.json();
  };
}

/** The decision for a run, from its context and an API: never throws. */
export async function decideRun(ctx, api) {
  try {
    const early = contextMiss(ctx);
    if (early) return { hit: false, reason: early, records: [] };
    const records = await gather(ctx, api);
    return { ...decide(ctx, records), records };
  } catch (e) {
    return { hit: false, reason: `could not decide: ${e instanceof Error ? e.message : String(e)}`, records: [] };
  }
}

/** One line per record with the raw fields read, for the summary (so the first releases show the real values). */
function describe(records) {
  return records.map(({ artifact, run }) => {
    const a = isObj(artifact) ? artifact : {};
    const r = isObj(run) ? run : {};
    const hr = isObj(r.head_repository) ? r.head_repository.id : undefined;
    return `- record ${String(a.id)} (made ${String(a.created_at)}, expired ${String(a.expired)}): run ${String(r.id)}, path ${String(r.path)}, event ${String(r.event)}, head repository ${String(hr)}, ${String(r.status)}/${String(r.conclusion)}, head ${String(r.head_sha)}`;
  });
}

/**
 * What the step outputs for a mode and a decision: only `act` (spelled exactly) lets a hit skip; any other or missing
 * mode reports.
 * @returns {{mode: "act" | "report", skip: boolean}}
 */
export function outcome(modeSetting, hit) {
  const mode = modeSetting === "act" ? "act" : "report";
  return { mode, skip: mode === "act" && hit === true };
}

async function main() {
  const env = process.env;
  let result;
  const git = (...args) => {
    try {
      return execFileSync("git", args, { encoding: "utf8" }).trim();
    } catch {
      return "";
    }
  };
  const ctx = {
    event: env.GITHUB_EVENT_NAME,
    ref: env.GITHUB_REF,
    attempt: env.GITHUB_RUN_ATTEMPT,
    sha: env.GITHUB_SHA,
    head: git("rev-parse", "HEAD"),
    tree: git("rev-parse", "HEAD^{tree}"),
    repo: env.GITHUB_REPOSITORY,
    repoId: env.GITHUB_REPOSITORY_ID,
    now: Date.now(),
  };
  try {
    result = await decideRun(ctx, githubApi(env.GH_TOKEN ?? ""));
  } catch (e) {
    result = { hit: false, reason: `could not decide: ${e instanceof Error ? e.message : String(e)}`, records: [] };
  }
  const { mode, skip } = outcome(env.REUSE_MODE, result.hit);
  const verb =
    mode === "act"
      ? result.hit
        ? "Reusing CI, the check is skipped"
        : "Running the full check"
      : result.hit
        ? "Would reuse CI (report only: the full check runs)"
        : "Would run the full check (report only)";
  const lines = [
    `### ${verb}`,
    "",
    `${result.hit ? "Hit" : "Miss"}: ${result.reason}.`,
    "",
    `Mode ${mode}; commit ${ctx.sha}, tree ${ctx.tree || "unknown"}; event ${ctx.event}, attempt ${ctx.attempt}; Node ${process.version}.`,
    ...describe(result.records),
  ];
  console.log(lines.join("\n"));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `hit=${result.hit}\nskip=${skip}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.log(`Could not decide (${e instanceof Error ? e.message : String(e)}): the full check runs.`);
  });
}
