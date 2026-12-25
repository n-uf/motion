/**
 * The property "An empty side docks as in 26.12.13": a side's one line (`column:<side>:$`, no column seen beside it) is
 * hit over its drawn box, less the rail, as 26.12.13 hit it, and less the band of a column there that draws nothing. Over the windows where a side shows no column
 * (`./empty-side-measure`: the new-column windows and host-shaped ones, flush and inset, with and without a rail drop
 * strip, the side's column closed, absent, folded into its rail, or the held panel floated out of it; and windows
 * captured from a host whose closed column's band stops short of the window's edge with no rail lane beside it):
 *
 * 1. **As in 26.12.13:** a release at every probe point of the side's box, after an approach at each of 2, 8 and 120 px
 *    a frame, commits what 26.12.13 commits there at that pace. Every difference is counted and listed, and one kind is
 *    allowed, by the docs: on the band of a column there that draws nothing the side's one line is not hit, so where
 *    26.12.13 opened a new column a release now joins that column, or, within 8 px of the band's outer side where that is
 *    not the window's edge, floats; and beyond the band, in the strip between it and the window's edge, the line is the
 *    only lane hit, so a slow release there opens the new column, as a fast one did in 26.12.13. On the rail too (a drawn rail or a rail drop strip keeps its own drop, as in
 *    26.12.13), a release commits what 26.12.13 commits.
 * 2. **No dead strip at the rail:** a slow rest on the side's rail, and a slow pass across it, land on the side's line;
 *    where the lane of a column that draws nothing lies over the rail too, in that column, as in 26.12.13 (a side's one
 *    line cuts nothing from it, and it wins the tie there, as it did; where 26.12.13 had the line there, the column
 *    now, as the line is not hit over its band). Where another lane owns the rail (it is drawn, with its tiles, or a rail drop strip lies over it) they land as in
 *    26.12.13, and never nowhere.
 *
 * The baseline is 26.12.13's lanes under today's landing model, not the released 26.12.13 whole: it is
 * `fixtures/empty-side-base.json`, written from that release's docking source by `scripts/empty-side/run.sh`, played
 * through this checkout's landing model, with `./empty-side-measure`, which this file reads too. So a difference is
 * docking's own change, with nothing of the landing model's in it.
 *
 * The windows are dealt to two test files, one after the other: `./empty-side.test.ts` and `./empty-side-2.test.ts`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import * as lib from "../src";
import { railDrawn } from "../src/helpers";
import { PACES, emptySideWindows, pressOf, probePoints, railPasses, railPoints, releasesAt } from "./empty-side-measure";
import { unruns } from "./new-column-hit-measure";

const here = dirname(fileURLToPath(import.meta.url));
type Side = { readonly commits: Record<string, string>; readonly rest?: string; readonly pass?: string };
const BASE = (JSON.parse(readFileSync(join(here, "fixtures", "empty-side-base.json"), "utf8")) as { windows: Record<string, Record<string, Side>> }).windows;

const inside = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

type Windows = ReturnType<typeof emptySideWindows>;

/** What the property found over some windows: the failures by clause, and how much of each case was seen. */
interface Result {
  readonly fail: Readonly<Record<string, readonly string[]>>;
  readonly counts: Readonly<Record<string, number>>;
}

/** The property's clauses 1 and 2, and its fixture (`base`), over `windows`. */
function check(windows: Windows): Result {
  const fail: Record<string, string[]> = {};
  const failed = (clause: string, what: string): void => void (fail[clause] ??= []).push(what);
  const counts: Record<string, number> = {};
  const count = (k: string, n = 1): void => void (counts[k] = (counts[k] ?? 0) + n);

  for (const { w, sides } of windows) {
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
      // 1. As in 26.12.13, at every probe point (the rail's after the box's), at each pace; on a closed column's band, the
      // line is no longer hit (`lessClosedBands`), so where 26.12.13 opened a new column there a release now joins the
      // column, or within 8 px of the band's outer side (not the window's edge) floats.
      const box = probePoints(s.box);
      const points = [...box, ...(s.rail ? railPoints(s.rail, s.box) : [])];
      const closed = w.state.edges.filter((e) => e.side === s.side && e.column === true && (seen.edges[e.id]?.cross ?? 0) <= 0).map((e) => e.id);
      const bands = d.drag.regions.lanes.filter((l) => closed.includes(l.id));
      const stage = w.state.stage;
      const nearOuter = (band: Rect, p: Point): boolean => {
        const outer = s.side === "right" ? band.x + band.width : band.x;
        const onEdge = Math.abs(outer - (s.side === "right" ? stage.x + stage.width : stage.x)) < 1;
        return !onEdge && Math.abs(p.x - outer) < 8;
      };
      for (const pace of PACES) {
        const now = releasesAt(createLandingModel, d, s, points, pace);
        const was = unruns(b.commits[pace] ?? "");
        if (was.length !== points.length) failed("base", `${w.name} | ${s.side} at ${pace} px/frame: ${was.length} points recorded, ${points.length} probed`);
        now.forEach((c, i) => {
          const p = points[i]!;
          count("releases");
          if (pace === PACES[0]) count("probe points");
          if (pace === PACES[0] && s.rail && inside(s.rail, p)) count("probe points on the rail");
          if (c === was[i]) return;
          const band = bands.find((l) => inside(l.rect, p));
          if (band && was[i] === s.line && (c.startsWith(`gap:${band.id}:`) || (c.startsWith("float") && nearOuter(band.rect, p)))) {
            count(`on a closed column's band, 26.12.13's new column now ${c.startsWith("float") ? "floats (outer 8 px)" : "joins the column"}, at ${pace} px/frame`);
            return;
          }
          // Beyond the band, in the strip between it and the window's edge, the side's one line is now the only lane hit:
          // a slow release there opens the new column, as a fast one did in 26.12.13 (the slow hand no longer carries the
          // column's lane over from the band).
          const flick = b.commits[120];
          if (!band && bands.length > 0 && c === s.line && bands.some((l) => was[i]!.startsWith(`gap:${l.id}:`)) && flick !== undefined) {
            const fast = unruns(flick)[i];
            if (fast === s.line) {
              count(`beyond a closed column's band, a slow release now opens the new column as a fast one did, at ${pace} px/frame`);
              return;
            }
          }
          count(s.rail && inside(s.rail, p) ? "differences on the rail" : "differences off the rail");
          failed("1", `${w.name} | ${s.side} at ${p.x.toFixed(1)},${p.y.toFixed(1)} at ${pace} px/frame: ${was[i]} -> ${c}`);
        });
      }
      // 2. The rail passes.
      const rail = railPasses(createLandingModel, d, s);
      if (!rail || !s.rail) continue;
      count("rails");
      const r = s.rail;
      const owned = railDrawn(seen.rails[s.side]) || d.drag.regions.lanes.some((l) => l.owns === true && overlap(l.rect, r));
      if (!owned) {
        count("rails no other lane owns");
        // Where the lane of a column that draws nothing lies over the rail too, a drop there goes into that column, as in
        // 26.12.13 (it wins the tie over the side's line there, as it did), and, where 26.12.13 had the side's line there,
        // now too: the line is not hit over that column's band.
        const intoEmpty = (c: string, wc: string | undefined): boolean =>
          (c === wc && w.state.edges.some((e) => e.side === s.side && e.column === true && (seen.edges[e.id]?.cross ?? 0) <= 0 && c.startsWith(`gap:${e.id}:`))) ||
          (wc === s.line && bands.some((l) => c.startsWith(`gap:${l.id}:`) && overlap(l.rect, r)));
        for (const [what, c, wc, shown] of [
          ["rest on", rail.rest, b.rest, rail.rest],
          ["pass across", rail.pass, b.pass, rail.passShown],
        ] as const) {
          if (c === s.line && shown === s.line) count(`slow ${what} the rail lands on the side's line`);
          else if (intoEmpty(c, wc) && shown === c) count(`slow ${what} the rail lands in the column that draws nothing${c === wc ? ", as in 26.12.13" : ", over its band (26.12.13: the side's line)"}`);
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
  return { fail, counts };
}

/** The test files the windows are dealt to. */
const PARTS = 2;

/** The property over part `part` of the windows (from 0): every `PARTS`-th one. */
export function describeEmptySides(part: number): void {
  describe(`an empty side docks as in 26.12.13 (part ${part + 1} of ${PARTS})`, () => {
    const all = emptySideWindows();
    const mine = all.filter((_, i) => i % PARTS === part);
    const { fail, counts } = check(mine);
    it("the property is not vacuous", () => {
      // eslint-disable-next-line no-console -- the property's counts, for whoever reads the log
      console.log(JSON.stringify(counts, null, 1));
      expect(all.length, "windows").toBeGreaterThan(60);
      expect(all.filter((x) => x.w.group === "host").length, "host-shaped windows").toBeGreaterThan(50);
      expect(counts.windows, "every window of this part played").toBe(mine.length);
      expect(
        ["probe points", "probe points on the rail", "rails no other lane owns", "rails another lane owns", "slow rest on the rail lands on the side's line", "slow pass across the rail lands on the side's line"].every((k) => (counts[k] ?? 0) > 0),
        JSON.stringify(counts),
      ).toBe(true);
      // The captured windows are in, and a fast release on their band, where 26.12.13 opened a new column, now joins.
      expect(counts["on a closed column's band, 26.12.13's new column now joins the column, at 120 px/frame"] ?? 0, "band releases that now join at 120 px/frame").toBeGreaterThan(0);
      // The inset strip's exemption is used: beyond a closed band, a slow release opens the new column as the flick did.
      expect(counts["beyond a closed column's band, a slow release now opens the new column as a fast one did, at 2 px/frame"] ?? 0, "inset-strip releases exempted at 2 px/frame").toBeGreaterThan(0);
    });
    it.each([
      ["1", "a release at every probe point of an empty side's box commits what 26.12.13 commits"],
      ["2", "a slow rest on an empty side's rail and a slow pass across it land on the side's line"],
      ["base", "every window and side is in the fixture"],
    ])("clause %s: %s", (clause, what) => {
      expect((fail[clause] ?? []).slice(0, 20), `${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
    });
  });
}
