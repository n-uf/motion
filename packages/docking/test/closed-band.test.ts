/**
 * The property "A closed column's band never opens a new column": on a side whose only column draws nothing (its
 * panels all closed, or folded into its rail with none drawn), a release on that column's band opens no new column
 * after the one approach every probe here uses (`releaseAfter`, below), at 2, 8 and 120 px a frame: the side's one
 * line (`column:<side>:$`) is not hit over the band. The docs: "Where
 * a side shows no column but holds one that draws nothing, a drop on its band goes into that column." Laid over the
 * band, the line won a fast rest wherever it was the deeper lane (it reaches the window's edge where an inset band
 * stops short of it), and a fast drag opened a new column where a slow one joined.
 *
 * 1. **The scene** (`fixtures/closed-band-scene.json`, captured from a host: an inset window 1400 px wide, the right
 *    column's one panel closed): at x 1200, y 400 a release joins the right column at 2, 8 and 120 px a frame; at
 *    x 1382 (6 px inside the band's outer side, 18 px from the window's edge) a slow one joins and none opens a new
 *    column. Before, 8 and 120 opened a new column at both.
 * Over that scene and host-shaped windows (inset and flush, 1400 and 1600 px wide, columns with and without a middle hit
 * band, the right column closed or folded into its rail and closed) and every empty-side window of
 * `./empty-side-measure` (1000 and 1280 px, and the captured window at four widths) whose side holds a column that
 * draws nothing, at probe points of that column's band (three heights; on a drawn rail too, a rail with no lane of
 * its own being no other lane, but off any other lane's hit area, a rail's or a rail drop strip's, which keeps its own
 * drop), after a 2, 8 and 120 px/frame approach:
 * 2. **Inside the margins:** more than 12 px (the reach of a held lane, `exit`) inside the band's inner side, from
 *    12.5 px every 48 px across, to at least 8 px (the still gate's depth) inside its outer side where that is not the
 *    window's edge, a release joins the column. This pins the case where the band covers the line's whole box too (the
 *    line is kept there, and the column's lane wins the tie).
 * 3. **The outer strip:** within 8 px of the band's outer side, where that is not the window's edge (2, 6, 7 and 8 px in), a
 *    release joins the column or floats, never a new column.
 * 4. **The rule as stated:** the side's one line is never hit over such a band (its `hits` meet no band), except where
 *    the band covers its whole box.
 * 5. **The inner margin, fast:** 2, 6, 8.5 and 10.5 px inside the band's inner side, a release at 8 or 120 px a frame
 *    opens no new column (it joins or floats; a slow one there can still open one: pending, below).
 * 6. **Another lane's points:** where another lane's hit area (a rail's, a rail drop strip's) holds a probe point of
 *    the band, that lane keeps its drop, and a release there opens no new column at any of the three paces.
 * **Pending** (an expected failure, `it.fails`): on the outer strip a release joins the column at every pace. A fast
 * one floats there today; it joins once a column that draws nothing gets no new-column line beside it. And, for the same
 * later change, 2, 6, 8.5 and 10.5 px inside the band's inner side a release joins the column at every pace (today a release there
 * may float, or after a slow approach that held the side's line, open a new column).
 *
 * The approach (`releaseAfter`): from the press point at 8 px a frame (16 ms) to 40 px outside the side's box, a rest
 * of 320 ms there, then at the pace to the point, a rest of 480 ms, the release.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel, LANDING_GATES, LANDING_MARGINS } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import * as lib from "../src";
import type { DockState } from "../src";
import { railDrawn } from "../src/helpers";
import { PACES, approachStart, emptySideWindows, pressOf, releaseAfter } from "./empty-side-measure";
import { FLUSH, INSET, kitState, type KitShape } from "./kit-window";
import type { HitWindow } from "./new-column-hit-windows";

const here = dirname(fileURLToPath(import.meta.url));
/** The still gate's depth (`LANDING_GATES.depth`): nearer a lane's side than this a fast rest enters no lane. */
const DEPTH = LANDING_GATES.depth;
/**
 * The reach of a held lane (`LANDING_MARGINS.exit`, 12 px): a lane holds while the pointer is within it of its hit
 * area. Within it of the band's inner side, a slow pointer that held the side's one line still holds it.
 */
const EXIT = LANDING_MARGINS.exit;

type Drag = ReturnType<typeof lib.dockDrag>;
type Pressed = NonNullable<ReturnType<typeof pressOf>>;
/** What a release at `to` commits after an approach at `pace` from `from` (`releaseAfter`). */
const releaseAt = (d: Pressed, from: Point, to: Point, pace: number): string => releaseAfter(createLandingModel, d, from, to, pace);

/** The scene's window. */
function sceneWindow(): HitWindow {
  const w = (JSON.parse(readFileSync(join(here, "fixtures", "closed-band-scene.json"), "utf8")) as { windows: { name: string; dragged: string; scene: DockState; options: { previous: lib.DockLayout } }[] }).windows[0]!;
  return { group: "host", name: `scene: ${w.name}`, state: w.scene, dragged: w.dragged, options: {}, previous: w.options.previous };
}

/** Host-shaped windows where the right column draws nothing: closed, or folded into its rail and closed. */
function hostWindows(): HitWindow[] {
  const out: HitWindow[] = [];
  const closed = (s: DockState): DockState => ({ ...s, items: { ...s.items, findings: { ...s.items.findings!, closed: true } } });
  const folded = (s: DockState): DockState => ({ ...s, items: { ...s.items, findings: { ...s.items.findings!, from: 2 } } });
  const middle = (s: DockState): DockState => ({ ...s, edges: s.edges.map((e) => (e.column ? { ...e, hitBand: "middle" as const } : e)), columns: { left: { ...s.columns!.left!, hitBand: "middle" }, right: { ...s.columns!.right!, hitBand: "middle" } } });
  for (const [shape, k] of [
    ["inset", INSET],
    ["flush", FLUSH],
  ] as [string, KitShape][])
    for (const W of [1400, 1600])
      for (const band of [false, true])
        for (const [how, state] of [
          ["closed", closed(kitState(k, { W, H: 800 }))],
          ["folded, closed", closed(folded(kitState(k, { W, H: 800 })))],
        ] as const) {
          const s = band ? middle(state) : state;
          for (const p of ["pages", "notes"]) out.push({ group: "host", name: `${shape} at ${W}${band ? ", middle band" : ""}, right column ${how}, ${p}`, state: s, dragged: p, options: {}, previous: lib.solve(s) });
        }
  return out;
}

/** A side of a window whose columns all draw nothing, with their bands (their lanes' rects) and the side's one line. */
interface ClosedSide {
  readonly side: "left" | "right";
  readonly edges: readonly string[];
  readonly bands: readonly Rect[];
  readonly line: Drag["regions"]["lanes"][number] | undefined;
  readonly rail: Rect | null;
}
function closedSides(w: HitWindow, d: Pressed): ClosedSide[] {
  const seen = lib.solve(w.state, { previous: w.previous });
  const out: ClosedSide[] = [];
  for (const side of ["left", "right"] as const) {
    const cols = w.state.edges.filter((e) => e.side === side && e.column === true);
    if (cols.length === 0 || cols.some((e) => (seen.edges[e.id]?.cross ?? 0) > 0)) continue;
    const lanes = d.drag.regions.lanes.filter((l) => cols.some((e) => e.id === l.id));
    if (lanes.length === 0) continue;
    const rail = seen.rails[side];
    const line = d.drag.regions.lanes.find((l) => l.id === `column:${side}:$`);
    out.push({ side, edges: lanes.map((l) => l.id), bands: lanes.map((l) => l.rect), line, rail: railDrawn(rail) ? rail.rect : null });
  }
  return out;
}

/**
 * The probe points of a band, in three parts, at three heights (on a drawn rail too: a rail with no lane of its own is
 * no other lane, so a point there is skipped only where another lane's hit area holds it):
 * - `inner`: every 48 px across, from just past the held lane's reach inside its inner side (12.5 px) to the still
 *   gate's depth inside its outer side (to its outer side where that is the window's edge, as deep as a pointer can
 *   go), and the last such point;
 * - `outer`: 2, 6, 7 and 8 px inside its outer side, where that side is not the window's edge (the depth margin there,
 *   up to where `inner` takes over at 8.5 px);
 * - `margin`: 2, 6, 8.5 and 10.5 px inside its inner side (within the held lane's reach, beside the side's one line).
 */
function bandPoints(band: Rect, side: "left" | "right", stage: Rect): { inner: Point[]; outer: Point[]; margin: Point[] } {
  const inner = side === "right" ? band.x : band.x + band.width;
  const outerSide = side === "right" ? band.x + band.width : band.x;
  const into = side === "right" ? 1 : -1;
  const open = Math.abs(outerSide - (side === "right" ? stage.x + stage.width : stage.x)) < 1;
  const last = band.width - (open ? 0.5 : DEPTH + 0.5);
  const xs: number[] = [];
  for (let d = EXIT + 0.5; d < last; d += 48) xs.push(inner + into * d);
  if (last > EXIT) xs.push(inner + into * last);
  const ys = [0.1, 0.5, 0.9].map((f) => band.y + band.height * f);
  const at = (list: number[]): Point[] => list.flatMap((x) => ys.map((y) => ({ x, y })));
  return { inner: at(xs), outer: open ? [] : at([2, 6, 7, 8].map((d) => outerSide - into * d)), margin: at([2, 6, 8.5, 10.5].map((d) => inner + into * d)) };
}

const inRect = (p: Point, r: Rect): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - 0.01 && b.x < a.x + a.width - 0.01 && a.y < b.y + b.height - 0.01 && b.y < a.y + a.height - 0.01;
const into = (c: string, edges: readonly string[]): boolean => edges.some((e) => c.startsWith(`gap:${e}:`));

const kind = (c: string, edges: readonly string[]): string => (into(c, edges) ? "joins" : c.startsWith("float") ? "floats" : c.startsWith("column:") ? "new column" : c);

describe("a closed column's band joins it at every pace", () => {
  it("clause 1: the scene never opens a new column on the band: x 1200 joins at every pace, x 1382 joins slowly and never opens one", () => {
    const w = sceneWindow();
    const d = pressOf(lib, w)!;
    const at = (x: number): string[] => PACES.map((p) => kind(releaseAt(d, { x: 1048, y: 400 }, { x, y: 400 }, p), ["right-0"]));
    expect(at(1200), "clause 1: a release at 1200,400 joins the closed column at every pace").toEqual(["joins", "joins", "joins"]);
    const outer = at(1382);
    expect(outer[0], "clause 1: a slow release at 1382,400 joins the closed column").toBe("joins");
    expect(outer.filter((k) => k !== "joins" && k !== "floats"), "clause 1: a release at 1382,400 joins or floats at every pace, never a new column").toEqual([]);
  });

  const counts: Record<string, number> = {};
  const count = (k: string, n = 1): void => void (counts[k] = (counts[k] ?? 0) + n);
  const fail: Record<string, string[]> = {};
  const failed = (clause: string, what: string): void => void (fail[clause] ??= []).push(what);
  const windows = [sceneWindow(), ...hostWindows(), ...emptySideWindows().map((x) => x.w)];
  for (const w of windows) {
    const d = pressOf(lib, w);
    if (!d) continue;
    for (const s of closedSides(w, d)) {
      count("sides");
      count(`${w.group} sides`);
      // 4. The rule as stated.
      let covered = false;
      if (s.line) {
        count("sides with the side's one line");
        const hits = s.line.hits;
        // Where the bands cover the line's whole box, nothing of it is left to hit elsewhere: it is kept, one rect with
        // the band, and the column's lane wins the tie (pinned at three paces by clause 2, its points counted apart).
        covered = s.bands.some((b) => b.x <= s.line!.rect.x + 0.01 && b.y <= s.line!.rect.y + 0.01 && b.x + b.width >= s.line!.rect.x + s.line!.rect.width - 0.01 && b.y + b.height >= s.line!.rect.y + s.line!.rect.height - 0.01);
        if (covered) count("sides whose band covers the line's box");
        else if (hits.some((h) => s.bands.some((b) => overlaps(h, b)))) failed("4", `${w.name} | ${s.side}: the side's one line is hit over a closed column's band`);
      }
      // Another lane over the band (a rail's, a rail drop strip's) keeps its own drop there, as in 26.12.13.
      const others = d.drag.regions.lanes.filter((l) => l !== s.line && !s.edges.includes(l.id));
      const ownedElsewhere = (p: Point): boolean => others.some((l) => l.hits.some((h) => p.x >= h.x && p.x <= h.x + h.width && p.y >= h.y && p.y <= h.y + h.height));
      // 2, 3 and the pending clause: every probe point of the band, at every pace.
      const box = s.line?.rect ?? s.bands[0]!;
      for (const band of s.bands) {
        const { inner, outer, margin } = bandPoints(band, s.side, w.state.stage);
        for (const [part, points] of [
          ["inner", inner],
          ["outer", outer],
          ["inner margin", margin],
        ] as const)
          for (const p of points) {
            if (ownedElsewhere(p)) {
              // 6. The other lane keeps its drop; whatever it takes, it opens no new column.
              count("band points another lane owns");
              PACES.forEach((pace) => {
                const c = releaseAt(d, approachStart(s.side, box, p), p, pace);
                if (kind(c, s.edges) === "new column") failed("6", `${w.name} | ${s.side} at ${p.x.toFixed(1)},${p.y.toFixed(1)} at ${pace} px/frame: ${c}`);
              });
              continue;
            }
            count(`${part} band points`);
            const fromInner = Math.abs(p.x - (s.side === "right" ? band.x : band.x + band.width));
            if (part === "inner" && Math.abs(fromInner - (EXIT + 0.5)) < 0.01) count("band points just past the held lane's reach (12.5 px)");
            if (s.rail && inRect(p, s.rail)) count(`${part} band points on a drawn rail`);
            if (covered) count(`${part} band points where the band covers the line's box`);
            PACES.forEach((pace) => {
              const c = releaseAt(d, approachStart(s.side, box, p), p, pace);
              const k = kind(c, s.edges);
              count(`${part} band: ${k} at ${pace} px/frame`);
              const where = `${w.name} | ${s.side} at ${p.x.toFixed(1)},${p.y.toFixed(1)} at ${pace} px/frame: ${c}`;
              if (part === "inner" && k !== "joins") failed("2", where);
              if (part === "outer" && k !== "joins" && k !== "floats") failed("3", where);
              if (part === "outer" && k !== "joins") failed("pending", where);
              if (part === "inner margin" && k !== "joins") failed("pending inner", where);
              if (part === "inner margin" && pace !== 2 && k === "new column") failed("5", where);
            });
          }
      }
    }
  }

  it("the property is not vacuous", () => {
    // eslint-disable-next-line no-console -- the property's counts, for whoever reads the log
    console.log(JSON.stringify(counts, null, 1));
    expect(counts.sides ?? 0, "sides").toBeGreaterThan(50);
    expect(counts["sides with the side's one line"] ?? 0, "sides with a line").toBeGreaterThan(40);
    expect(counts["inner band points"] ?? 0, "inner band points").toBeGreaterThan(500);
    expect(counts["outer band points"] ?? 0, "outer band points").toBeGreaterThan(10);
    expect(counts["inner margin band points"] ?? 0, "inner margin band points").toBeGreaterThan(10);
    expect(counts["band points just past the held lane's reach (12.5 px)"] ?? 0, "band points at 12.5 px").toBeGreaterThan(10);
    expect(counts["inner band points on a drawn rail"] ?? 0, "inner band points on a drawn rail").toBeGreaterThan(0);
    expect(counts["inner margin band points on a drawn rail"] ?? 0, "inner margin band points on a drawn rail").toBeGreaterThan(0);
    expect(counts["band points another lane owns"] ?? 0, "band points another lane owns").toBeGreaterThan(100);
    expect(counts["inner band points where the band covers the line's box"] ?? 0, "band points where the band covers the line's box").toBeGreaterThan(0);
  });
  it.each([
    ["2", "a release on a closed column's band, more than 12 px inside its inner side and at least 8 px inside an outer side not on the window's edge, joins it at 2, 8 and 120 px a frame"],
    ["3", "within 8 px of a closed column's band's outer side, a release joins it or floats at 2, 8 and 120 px a frame, never a new column"],
    ["4", "the side's one line is never hit over a closed column's band"],
    ["5", "2, 6, 8.5 and 10.5 px inside a closed column's band's inner side, a release at 8 and 120 px a frame opens no new column"],
    ["6", "where another lane's hit area holds a point of a closed column's band, a release there opens no new column at 2, 8 and 120 px a frame"],
  ])("clause %s: %s", (clause, what) => {
    expect((fail[clause] ?? []).slice(0, 20), `clause ${clause}: ${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
  });
  // Pending: an expected failure, so the suite goes red the day it passes unnoticed. A fast release within 8 px of the
  // band's outer side floats today (the still gate's depth margin); it joins once a column that draws nothing gets no
  // new-column line beside it.
  it.fails("pending, until a column that draws nothing gets no new-column line beside it: within 8 px of a closed column's band's outer side, a release joins it at every pace", () => {
    expect(fail.pending ?? [], `pending: ${(fail.pending ?? []).length} releases on the outer strip do not join`).toEqual([]);
  });
  // Pending, the same later change: within the held lane's reach of the band's inner side (2, 6, 8.5 and 10.5 px in),
  // where the side's one line's hit area begins, a slow pointer that held the line keeps it, and a release that only
  // rests there floats; so a release there may open a new column or float today. It joins once the line is gone.
  it.fails("pending, until a column that draws nothing gets no new-column line beside it: 2, 6, 8.5 and 10.5 px inside a closed column's band's inner side, a release joins it at every pace", () => {
    expect(fail["pending inner"] ?? [], `pending: ${(fail["pending inner"] ?? []).length} releases by the band's inner side do not join`).toEqual([]);
  });
});
