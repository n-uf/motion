/**
 * The property "A closed column's band joins it at every pace": on a side whose only column draws nothing (its panels
 * all closed, or folded into its rail with none drawn), a release on that column's band goes into that column, whatever
 * the pace of the approach. The docs: "Where a side shows no column but holds one that draws nothing, a drop on its band
 * goes into that column." The side's one line (`column:<side>:$`) is hit over its box less the rail and less that band,
 * so the two lanes never lie over the band together, and no gate (the path gate on a slow approach, the still gate's
 * "deeper lane wins" after a fast one) can pick the line there.
 *
 * 1. **The scene** (`fixtures/closed-band-scene.json`, captured from a host: an inset window 1400 px wide, the right
 *    column's one panel closed): a release at x 1382, y 400 (6 px inside the band's outer side, 18 px from the window's
 *    edge) lands in the right column at 2, 8 and 120 px a frame. Before, 8 and 120 landed on the side's line.
 * 2. **The property:** over that scene and host-shaped windows (inset and flush, 1400 and 1600 px wide (the empty-side windows bring 1000 and 1280), columns with and
 *    without a middle hit band, the right column closed or folded into its rail and closed) and every empty-side window
 *    of `./empty-side-measure` whose side holds a column that draws nothing, at every probe point of that column's band
 *    (every 48 px across, its outer 6 px, three heights) at least the still gate's depth (8 px) inside its inner side and
 *    off a drawn rail, a release after a 2, 8 or 120 px/frame approach goes into that column.
 * 3. **The rule as stated:** the side's one line is never hit over such a band (its `hits` meet no band), and it keeps
 *    hits where the band does not reach (the inset strip at the window's edge).
 *
 * The approach: from the press point at 8 px a frame (16 ms) to 40 px outside the side's box, a rest of 320 ms there,
 * then at the pace to the point, a rest of 480 ms, the release.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import * as lib from "../src";
import type { DockState } from "../src";
import { railDrawn } from "../src/helpers";
import { emptySideWindows, pressOf } from "./empty-side-measure";
import { FLUSH, INSET, kitState, type KitShape } from "./kit-window";
import type { HitWindow } from "./new-column-hit-windows";

const here = dirname(fileURLToPath(import.meta.url));
const PACES = [2, 8, 120] as const;
/** The still gate's depth (`LANDING_GATES.depth`): nearer a lane's inner side a rest enters no lane, whatever the pace. */
const DEPTH = 8;

type Drag = ReturnType<typeof lib.dockDrag>;
type Pressed = { readonly drag: Drag; readonly press: Point };
const heldOf = (h: { kind: string; spot?: string; point: Point }) => (h.kind === "float" ? { kind: "float" as const, point: h.point } : { kind: "spot" as const, spot: h.spot!, point: h.point });

/** A release at `to` after an approach at `step` px a frame from `from` (held 320 ms there first): the target it commits. */
function releaseAt(d: Pressed, from: Point, to: Point, step: number): string {
  const drag = d.drag;
  const model = createLandingModel({ ...drag, landingOf: (s) => drag.after(heldOf(s)).landing, spotsOf: (sp) => drag.spotsOf(sp), preview: { mode: "snap" } });
  const target = new Map(drag.regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id] as const)));
  let t = 0;
  let at = d.press;
  const sample = (p: Point): void => void model.update((at = p), (t += 16));
  const glide = (b: Point, pace: number): void => {
    const a = at;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / pace));
    for (let i = 1; i <= n; i++) sample({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  };
  const hold = (ms: number): void => {
    for (let k = 0; k < ms; k += 16) sample(at);
  };
  sample(at);
  glide({ x: at.x + 12, y: at.y }, step);
  hold(80);
  glide(from, 8);
  hold(320);
  glide(to, step);
  hold(480);
  const rel = model.release(at, t);
  return !rel ? "none" : rel.kind === "float" ? "float" : rel.home ? "home" : (target.get(rel.spot) ?? rel.spot);
}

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

/** The probe points of a band: every 48 px across from the still gate's depth inside its inner side, its outer 6 px, three heights. */
function bandPoints(band: Rect, side: "left" | "right", rail: Rect | null): Point[] {
  const inner = side === "right" ? band.x : band.x + band.width;
  const into = side === "right" ? 1 : -1;
  const outer = side === "right" ? band.x + band.width - 6 : band.x + 6;
  const xs: number[] = [];
  for (let d = DEPTH + 0.5; d < band.width - 6; d += 48) xs.push(inner + into * d);
  xs.push(outer);
  const ys = [0.1, 0.5, 0.9].map((f) => band.y + band.height * f);
  const off = (p: Point): boolean => !rail || !(p.x >= rail.x && p.x <= rail.x + rail.width && p.y >= rail.y && p.y <= rail.y + rail.height);
  return xs.flatMap((x) => ys.map((y) => ({ x, y }))).filter(off);
}

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - 0.01 && b.x < a.x + a.width - 0.01 && a.y < b.y + b.height - 0.01 && b.y < a.y + a.height - 0.01;
const into = (c: string, edges: readonly string[]): boolean => edges.some((e) => c.startsWith(`gap:${e}:`));

describe("a closed column's band joins it at every pace", () => {
  it("clause 1: the scene at x 1382, y 400 lands in the right column at 2, 8 and 120 px a frame", () => {
    const w = sceneWindow();
    const d = pressOf(lib, w)!;
    const got = PACES.map((p) => releaseAt(d, { x: 1048, y: 400 }, { x: 1382, y: 400 }, p));
    expect(
      got.map((c) => (into(c, ["right-0"]) ? "right-0" : c)),
      "clause 1: a release at 1382,400 joins the closed column at every pace",
    ).toEqual(["right-0", "right-0", "right-0"]);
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
      // 3. The rule as stated.
      if (s.line) {
        count("sides with the side's one line");
        const hits = s.line.hits ?? [s.line.rect];
        // Where the bands cover the line's whole box, nothing of it is left to hit elsewhere: it is kept, one rect with the band.
        const covered = s.bands.some((b) => b.x <= s.line!.rect.x + 0.01 && b.y <= s.line!.rect.y + 0.01 && b.x + b.width >= s.line!.rect.x + s.line!.rect.width - 0.01 && b.y + b.height >= s.line!.rect.y + s.line!.rect.height - 0.01);
        if (covered) count("sides whose band covers the line's box");
        else if (hits.some((h) => s.bands.some((b) => overlaps(h, b)))) failed("3", `${w.name} | ${s.side}: the side's one line is hit over a closed column's band`);
      }
      // Another lane over the band (a rail's, a rail drop strip's) keeps its own drop there, as in 26.12.13.
      const others = d.drag.regions.lanes.filter((l) => l !== s.line && !s.edges.includes(l.id));
      const ownedElsewhere = (p: Point): boolean => others.some((l) => (l.hits ?? [l.rect]).some((h) => p.x >= h.x && p.x <= h.x + h.width && p.y >= h.y && p.y <= h.y + h.height));
      // 2. Every probe point of the band, at every pace.
      const box = s.line?.rect ?? s.bands[0]!;
      const from = { x: s.side === "right" ? box.x - 40 : box.x + box.width + 40, y: 0 };
      for (const band of s.bands)
        for (const p of bandPoints(band, s.side, s.rail)) {
          if (ownedElsewhere(p)) {
            count("band points another lane owns (skipped)");
            continue;
          }
          count("band points");
          const got = PACES.map((pace) => releaseAt(d, { ...from, y: p.y }, p, pace));
          got.forEach((c, i) => {
            count("releases");
            if (!into(c, s.edges)) count(`clause 2 misses at ${PACES[i]} px/frame: ${c.replace(/:[^:]*$/, "")}`);
            if (!into(c, s.edges)) failed("2",`${w.name} | ${s.side} at ${p.x.toFixed(1)},${p.y.toFixed(1)} at ${PACES[i]} px/frame: ${c}`);
          });
        }
    }
  }

  it("the property is not vacuous", () => {
    // eslint-disable-next-line no-console -- the property's counts, for whoever reads the log
    console.log(JSON.stringify(counts, null, 1));
    expect(counts.sides ?? 0, "sides").toBeGreaterThan(50);
    expect(counts["sides with the side's one line"] ?? 0, "sides with a line").toBeGreaterThan(40);
    expect(counts.releases ?? 0, "releases").toBeGreaterThan(1500);
  });
  it.each([
    ["2", "a release on a closed column's band joins it, at 2, 8 and 120 px a frame"],
    ["3", "the side's one line is never hit over a closed column's band"],
  ])("clause %s: %s", (clause, what) => {
    expect((fail[clause] ?? []).slice(0, 20), `clause ${clause}: ${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
  });
});
