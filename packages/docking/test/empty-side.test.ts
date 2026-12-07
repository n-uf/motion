/**
 * The property "An empty side docks as in 26.12.13": a side's one line (`column:<side>:$`, no column seen beside it) is
 * hit over its drawn box, less the rail, as 26.12.13 hit it. Over the windows where a side shows no column
 * (`./empty-side-measure`: the new-column windows and host-shaped ones, flush and inset, with and without a rail drop
 * strip, the side's column closed, absent, folded into its rail, or the held panel floated out of it):
 *
 * 1. **As in 26.12.13:** a release at every probe point of the side's box commits what 26.12.13 commits there. Every
 *    difference is counted and listed; the only ones allowed are on the rail.
 * 2. **No dead strip at the rail:** a slow rest on the side's rail, and a slow pass across it, land on the side's line;
 *    where the lane of a column that draws nothing lies over the rail too, in that column, as in 26.12.13 (a side's one
 *    line cuts nothing from it, and it wins the tie there, as it did). Where another lane owns the rail (it is drawn, with its tiles, or a rail drop strip lies over it) they land as in
 *    26.12.13, and never nowhere.
 *
 * The baseline is 26.12.13's lanes under today's landing model, not the released 26.12.13 whole: it is
 * `fixtures/empty-side-base.json`, written from that release's docking source by `scripts/empty-side/run.sh`, played
 * through this checkout's landing model, with `./empty-side-measure`, which this file reads too. So a difference is
 * docking's own change, with nothing of the landing model's in it.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import * as lib from "../src";
import { railDrawn } from "../src/helpers";
import { emptySideWindows, pressOf, probePoints, railPasses, railPoints, releasesAt } from "./empty-side-measure";
import { unruns } from "./new-column-hit-measure";

const here = dirname(fileURLToPath(import.meta.url));
type Side = { readonly commits: string; readonly rest?: string; readonly pass?: string };
const BASE = (JSON.parse(readFileSync(join(here, "fixtures", "empty-side-base.json"), "utf8")) as { windows: Record<string, Record<string, Side>> }).windows;

const fail: Record<string, string[]> = {};
const failed = (clause: string, what: string): void => void (fail[clause] ??= []).push(what);
const counts: Record<string, number> = {};
const count = (k: string, n = 1): void => void (counts[k] = (counts[k] ?? 0) + n);
const onRail: string[] = [];
const offRail = new Map<string, number>();
const inside = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const kind = (c: string | undefined): string => (!c ? "-" : c.startsWith("float") ? "float" : c.split(":").slice(0, 2).join(":"));

for (const { w, sides } of emptySideWindows()) {
  const d = pressOf(lib, w);
  if (!d) continue;
  const base = BASE[w.name];
  if (!base) {
    failed("base", `${w.name}: not in the fixture`);
    continue;
  }
  count("windows");
  count(`${w.group} windows`);
  const seen = lib.solve(w.state, { previous: w.previous });
  for (const s of sides) {
    const b = base[s.side];
    if (!b) {
      failed("base", `${w.name} | ${s.side}: not in the fixture`);
      continue;
    }
    count("empty sides");
    // 1. As in 26.12.13, at every probe point (the rail's after the box's).
    const box = probePoints(s.box);
    const points = [...box, ...(s.rail ? railPoints(s.rail, s.box) : [])];
    const now = releasesAt(createLandingModel, d, points);
    const was = unruns(b.commits);
    if (was.length !== points.length) failed("base", `${w.name} | ${s.side}: ${was.length} points recorded, ${points.length} probed`);
    now.forEach((c, i) => {
      const p = points[i]!;
      count("probe points");
      if (s.rail && inside(s.rail, p)) count("probe points on the rail");
      if (c === was[i]) return;
      const at = `${w.name} | ${s.side} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${was[i]} -> ${c}`;
      if (s.rail && inside(s.rail, p)) {
        count(`differences on the rail, ${kind(was[i])} -> ${kind(c)}`);
        onRail.push(at);
      } else {
        count(`differences off the rail, ${kind(was[i])} -> ${kind(c)}`);
        offRail.set(w.name, (offRail.get(w.name) ?? 0) + 1);
        failed("1", at);
      }
    });
    // 2. The rail passes.
    const rail = railPasses(createLandingModel, d, s);
    if (!rail || !s.rail) continue;
    count("rails");
    const r = s.rail;
    const owned = railDrawn(seen.rails[s.side]) || d.drag.regions.lanes.some((l) => l.owns === true && overlap(l.rect, r));
    if (!owned) {
      count("rails no other lane owns");
      // Where the lane of a column that draws nothing lies over the rail too, a drop there goes into that column, as in
      // 26.12.13 (it wins the tie over the side's line there, as it did).
      const intoEmpty = (c: string, wc: string | undefined): boolean =>
        c === wc && w.state.edges.some((e) => e.side === s.side && e.column === true && (seen.edges[e.id]?.cross ?? 0) <= 0 && c.startsWith(`gap:${e.id}:`));
      for (const [what, c, wc, shown] of [
        ["rest on", rail.rest, b.rest, rail.rest],
        ["pass across", rail.pass, b.pass, rail.passShown],
      ] as const) {
        if (c === s.line && shown === s.line) count(`slow ${what} the rail lands on the side's line`);
        else if (intoEmpty(c, wc) && shown === c) count(`slow ${what} the rail lands in the column that draws nothing, as in 26.12.13`);
        else failed("2", `${w.name} | ${s.side}: a slow ${what} the rail shows ${shown} and commits ${c}, not the side's line ${s.line} (26.12.13 ${wc ?? "-"})`);
      }
      continue;
    }
    count("rails another lane owns");
    for (const [what, c, wc] of [
      ["rest on", rail.rest, b.rest],
      ["pass across", rail.pass, b.pass],
    ] as const) {
      if (c !== wc) failed("2", `${w.name} | ${s.side}: a slow ${what} the owned rail commits ${c}, 26.12.13 ${wc ?? "-"}`);
      if (c === "none" || c.startsWith("float")) count(`slow ${what} an owned rail lands nowhere, as in 26.12.13`);
    }
  }
}

describe("an empty side docks as in 26.12.13", () => {
  it("the property is not vacuous", () => {
    // eslint-disable-next-line no-console -- the property's counts and the differences on the rail, for whoever reads the log
    console.log(JSON.stringify(counts, null, 1), `\n${onRail.slice(0, 40).join("\n")}`, `\n${[...offRail].map(([k, n]) => `off the rail: ${k}: ${n}`).join("\n")}`);
    expect(counts.windows ?? 0, "windows").toBeGreaterThan(60);
    expect(counts["host windows"] ?? 0, "host-shaped windows").toBeGreaterThan(50);
    expect(
      ["probe points", "probe points on the rail", "rails no other lane owns", "rails another lane owns", "slow rest on the rail lands on the side's line", "slow pass across the rail lands on the side's line"].every((k) => (counts[k] ?? 0) > 0),
      JSON.stringify(counts),
    ).toBe(true);
  });
  it.each([
    ["1", "a release at every probe point of an empty side's box commits what 26.12.13 commits, but on the rail"],
    ["2", "a slow rest on an empty side's rail and a slow pass across it land on the side's line"],
    ["base", "every window and side is in the fixture"],
  ])("clause %s: %s", (clause, what) => {
    expect((fail[clause] ?? []).slice(0, 20), `${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
  });
});
