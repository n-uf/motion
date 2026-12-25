/**
 * The property "A new column's lane is hit on its line": a new column's lane beside a seen column is hit only where
 * `targets()` offers its line; a side's one line, with no column seen beside it, over its drawn box less the rail. The
 * place its box lands on is where it is drawn. A new-column line owns its zone, as a
 * drawn rail owns its rect: a column's lane is not hit inside it. A lane says where it is hit in `hits`, inside its
 * `rect`. Every new-column line is its own lane. Over the one-layout sweep's windows, the two host scenes at 700 to
 * 1100 px and the host-shaped windows (a column of two panels, one held, flush and inset, with and without a rail strip:
 * `./new-column-hit-windows`), every side, with and without a drawn rail:
 *
 * 1. **Hit where offered:** a new column's lane beside a seen column is hit only where `targets()` offers its line, so
 *    that it never takes that column's place. A side's one line, with no column seen beside it, is hit over its drawn
 *    box, less the rail: on a side that shows no column there is nothing else to mean. (At every point of the `hits` of
 *    a lane beside a seen column, `targets()` offers one of that lane's targets; a side's one line's `hits` are its
 *    `rect` less the drawn rail.)
 * 2. **Not shrunk too far:** wherever `targets()` picks a new-column line inside that line's lane's `rect`, the line's
 *    lane is hit.
 * 3. At every point of a new-column line's zone that lies inside that line's lane's `rect`, exactly one lane is hit, the
 *    line's (a side's one line cuts nothing: the lane of a column there that draws nothing is hit too, as in 26.12.13). At every point of a column where `targets()` picks one of the column's gaps, the column's lane is hit. The
 *    pieces of a line's zone outside its lane's `rect` are counted, and the lanes hit there are 26.12.13's: none.
 * 4. Besides new-column lanes, only a column's lane changes, and only by losing the zones of the new-column lines
 *    `targets()` offers inside it. Every other lane keeps its 26.12.13 hit rect.
 * 5. **Marks stay:** every lane's marks (at rest and with each spot held) and every line's band are 26.12.13's, but in
 *    the windows where two lines shared a lane (one more lane draws its marks there), and in those whose title bar's
 *    marks lay over a grown fixed item in 26.12.13 (`./marks-growing-title.test.ts`): there they are the ones pinned
 *    since (`TITLED`), and each such window has a grown fixed item.
 * 6. Changes go toward the pick. On the resting walks, wherever a release commits something other than it did in
 *    26.12.13, it commits what `targets()` picks at that point. Every other difference (to the float, or to a drop
 *    `targets()` does not pick there) is listed by kind and count, and is within the reach bar.
 * 7. **The pending runs come back:** the rail-corner runs are in the committed sweep (`./one-layout-rail.test.ts`,
 *    "one answer over a rail") and the column pin (`./one-layout-column-overlap.test.ts`), none pending.
 * 8. Every lane's `hits` lie inside its `rect`, are never empty and do not overlap. Every lane's `rect` equals
 *    26.12.13's (a lane whose id changed is matched by its line). `hits` is `[rect]` for every lane that is neither a
 *    new column's nor cut.
 * 9. **The cut is exact.** A column's lane is hit at exactly the points of its 26.12.13 rect that lie outside every zone
 *    of a new-column line `targets()` offers inside it.
 * 10. **One rect changes nothing** and 11. **the split does not show**: `@n-uf/motion`'s `scripts/hits-corpus/run.sh`
 *    (its whole corpus with every lane's `hits` as `[rect]`, and cut in four).
 * 12. **The two red tests pass, unedited:** "away and back is home", flush and inset (`./lanes.test.ts`).
 * Identity: every new-column line `targets()` offers is its own lane: no two lines share a lane id or a spot id; the id
 * names the stage side, the seen column the line lies beside and which side of it; the lane is hit on that line's zone
 * and lands what that target lands. An id of 26.12.13 is kept exactly where it already named that column and that
 * side. Every other id changes, counted by kind: named another column or side, was the shared fallback, had no lane.
 *
 * And the bars: **reach**, per walk onto a line, the line's landing shows at no fewer resting points than 26.12.13, or
 * (for a line beside a seen column) than two thirds of the zone, whichever is smaller; for a side's one line the bar is
 * 26.12.13's count; **the seam**: a point of a column within `depth` of a new-column
 * line's zone may differ from 26.12.13: where 26.12.13 took the line's lane through the overlap, the frame is now the
 * column's own, open and pending on the column until its gate. Every such point is listed with its window
 * (`SEAM_POINTS`), and each listed point is checked: it lies in the column, within `depth` of a line's zone, and
 * 26.12.13 had two lanes under it. No walk first differs at a point farther than `depth` from a line's zone. After a
 * listed, checked point, the same walk's later frames may differ; they are listed with it, and what a release commits
 * there stays under clause 6. **The rule over a refused place**: over a refused place, wherever the lanes under the
 * pointer are the ones 26.12.13 had there, the frame takes what it took in 26.12.13. Where the lanes changed (fewer
 * now), the frame is counted by kind: what was entered before and what is entered now. On the last frame of
 * a slow rest, none of them names a pending lane while a release there lands nowhere. The frames before the gate opens
 * are counted: those in probes whose lanes changed, and those equal to 26.12.13's. **One allowance, "pending past the
 * corner hold"**: a probe whose last frame keeps the held lane (refused, no spot, no landing) and names a pending lane
 * differs from 26.12.13 in that pending lane only, when the pending lane is another lane the point lies in, its rect
 * touches the held lane's, the point lies farther than `exit + path` from the held lane's hit area, and the point is
 * not along one of the pending lane's refused stretches. Such a probe's frames equal 26.12.13's with `pending` left
 * out, its pending lane is no failure where the lanes changed, and the allowed probes are counted exactly.
 *
 * Reported, not asserted: every point where two or more lanes are still hit, by kind, width and number of windows; the
 * windows where `targets()` picks something other than home inside the held panel's own place.
 *
 * 26.12.13's side is `fixtures/new-column-hit-base.json`, written from that release's source (docking and the landing
 * model) by `scripts/new-column-hit/run.sh` with `./new-column-hit-measure`, which this file reads too.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel, LANDING_GATES, LANDING_MARGINS, type LandingFrame } from "@n-uf/motion/drag";
import { EPS, subtract, type Point, type Rect } from "@n-uf/placement";
import * as lib from "../src";
import { railDrawn } from "../src/helpers";
import { columnLinesOf } from "../src/targets";
import { dragOf, fmt, hitIn, hitsOf, inside, isNewColumn, linesOf, marksOf, nameOf, offers, pickerOf, probesOf, seamWalksOf, STILL, unruns, walksOf } from "./new-column-hit-measure";
import { hitWindows } from "./new-column-hit-windows";

const here = dirname(fileURLToPath(import.meta.url));
type Base = {
  readonly rects: Record<string, string>;
  readonly marks: string;
  readonly lines: Record<string, { band: string; lane: string; spot: string; rect: string }>;
  readonly walks: Record<string, { shown: string; commit: string }>;
  readonly seams: Record<string, string>;
  readonly probes: Record<string, { lanes: string; frames: string; bare: string; entered: boolean }>;
};
const BASE = (JSON.parse(readFileSync(join(here, "fixtures", "new-column-hit-base.json"), "utf8")) as { windows: Record<string, Base> }).windows;

/**
 * The windows where two lines shared a lane in 26.12.13: two new-column lines on either side of one column keyed alike
 * (`column:right:$`), one spot id for both, so the inner line had no spot and a release on it committed the outer one.
 */
const SHARED = ["two right columns, ring 0 holding p1, panel p2", "two right columns, ring 0 holding p1, panel p2, empty lanes as edges"];
/**
 * The windows whose marks differ from 26.12.13's because one lay over a grown fixed item (a title filling its bar), with
 * their marks' digest since (`marksOf`). Only the marks of the lane that holds that item differ.
 */
const TITLED = JSON.parse(readFileSync(join(here, "fixtures", "new-column-hit-title-marks.json"), "utf8")) as Record<string, string>;
/**
 * The seam points: where a walk's frame differs from 26.12.13 at a point of a column within `depth` of a new-column
 * line's zone (the clause "the seam"), by window, column and pointer. A walk that passes one (to 0.01 px) carries its
 * difference on to its later frames.
 */
const SEAM_AT = [
  [804.2627737226277, 74.92700729927007],
  [804.8648648648649, 93.22972972972973],
  [804.7297297297297, 93.22972972972973],
] as const;
const SEAM_POINTS: readonly { readonly window: string; readonly column: string; readonly x: number; readonly y: number }[] = [
  "two right columns, ring 2 holding p1, panel p1",
  "two right columns, ring 2 holding p1, panel p1, empty lanes as edges",
].flatMap((window) => SEAM_AT.map(([x, y]) => ({ window, column: "col-right", x, y })));
const seamMet = new Set<number>();
/** A landing model maker that logs every frame of each model it makes (one log per model, in order). */
function recorder(): { logs: { p: Point; f: LandingFrame }[][]; create: typeof createLandingModel } {
  const logs: { p: Point; f: LandingFrame }[][] = [];
  const create: typeof createLandingModel = (o) => {
    const m = createLandingModel(o);
    const log: { p: Point; f: LandingFrame }[] = [];
    logs.push(log);
    return {
      ...m,
      update: (p: Point, time: number) => {
        const f = m.update(p, time);
        log.push({ p: { ...p }, f });
        return f;
      },
    };
  };
  return { logs, create };
}
const parseRect = (s: string): Rect => {
  const [xy, wh] = s.split(" ");
  const [x, y] = xy!.split(",").map(Number);
  const [width, height] = wh!.split("x").map(Number);
  return { x: x!, y: y!, width: width!, height: height! };
};
const gap = (r: Rect, p: Point): number => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.width), Math.max(r.y - p.y, 0, p.y - r.y - r.height));
/** The depth gate, px: the seam's near band. */
const DEPTH = 8;
/**
 * Two rects meet: they overlap or touch (within 1 px), corners included. A copy of `touches` in `@n-uf/motion`'s
 * `src/drag/landing/lanes.ts`, which is not exported: if that one changes, change this one with it.
 */
const meets = (a: Rect, b: Rect): boolean => a.x <= b.x + b.width + 1 && b.x <= a.x + a.width + 1 && a.y <= b.y + b.height + 1 && b.y <= a.y + a.height + 1;
/** The corner hold's far side: past this from the held lane's hit area, the landing model's `exit + path` (its defaults, as the probes run it). */
const PAST_HOLD = LANDING_MARGINS.exit + LANDING_GATES.path;
/**
 * `p` lies along one of the lane's refused stretches. A copy of `overRefusedStretch` (with `alongOf`) in `@n-uf/motion`'s
 * `src/drag/landing/lanes.ts`, which is not exported: if that one changes, change this one with it.
 */
const overRefusedStretch = (lane: { readonly axis: "x" | "y"; readonly refused: readonly { readonly along: readonly [number, number] }[] }, p: Point): boolean => {
  const a = lane.axis === "x" ? p.x : p.y;
  return lane.refused.some((r) => a >= r.along[0] && a <= r.along[1]);
};

const fail: Record<string, string[]> = {};
const failed = (clause: string, what: string): void => void (fail[clause] ??= []).push(what);
const counts: Record<string, number> = {};
const count = (k: string, n = 1): void => void (counts[k] = (counts[k] ?? 0) + n);
const twoLanes = new Map<string, Set<string>>();
const notHome = new Map<string, Set<string>>();
const otherDiffs = new Map<string, number>();
const carriedOn: string[] = [];
const reachBars: number[] = [];
/** The probes (window and name) the allowance "pending past the corner hold" covers. */
const allowedNames = new Set<string>();

/** Points over `r`: every `dx` px across x, every `dy` px down y, half a pixel in from the edges. */
function grid(r: Rect, dx: number, dy: number): Point[] {
  const out: Point[] = [];
  for (let x = r.x + 0.5; x < r.x + r.width; x += dx) for (let y = r.y + 0.5; y < r.y + r.height; y += dy) out.push({ x, y });
  return out;
}
/** Where `a` and `b` meet (a width or height of 0 where they don't). */
const meetOf = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
};
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
const within = (a: Rect, b: Rect): boolean => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.width <= b.x + b.width + EPS && a.y + a.height <= b.y + b.height + EPS;

for (const w of hitWindows()) {
  const d = dragOf(lib, w);
  if (!d) continue;
  count("windows");
  count(`${w.group} windows`);
  const seen = lib.solve(w.state, { previous: w.previous });
  const lanes = d.drag.regions.lanes;
  const lines = lib.targets(w.state, w.dragged, d.options).filter((t) => t.place.kind === "column");
  // The line each of them lies on, by its id.
  const lineOf = columnLinesOf(w.state, w.dragged, d.options);
  const pick = pickerOf(lib, w, d.options);
  const piecesOf = (t: { hit: Rect; hits?: readonly Rect[] }): readonly Rect[] => t.hits ?? [t.hit];
  const laneOf = (id: string) => lanes.find((l) => l.spots.some((s) => s.target.id === id));
  const hitAt = (p: Point) => lanes.filter((l) => hitIn(l, p));
  const isColumn = (id: string): boolean => !!w.state.edges.find((e) => e.id === id && (e.side === "left" || e.side === "right"));
  // A side's one line, with no column seen beside it (`column:<side>:$`).
  const isOneLine = (l: (typeof lanes)[number]): boolean => l.spots.some((s) => s.target.place.kind === "column" && lineOf.get(s.target.id)?.column === null);
  const railLess = (rs: readonly Rect[], side: "left" | "right"): Rect[] => {
    const rail = seen.rails[side];
    return (railDrawn(rail) ? rs.flatMap((r) => subtract(r, rail.rect)) : [...rs]).filter((p) => p.width > EPS && p.height > EPS);
  };
  const sideOf = (l: (typeof lanes)[number]): "left" | "right" => (l.spots[0]!.target.place as { side: "left" | "right" }).side;
  // A line's zone: where `targets()` offers it, inside its lane's rect, less the drawn rail. The line owns it, whether its
  // lane is hit there only or over its box.
  const zoneOf = (l: (typeof lanes)[number]): Rect[] => {
    const z = railLess(l.spots.flatMap((s) => piecesOf(s.target)).map((r) => meetOf(r, l.rect)), sideOf(l));
    return z.length === 0 ? [l.rect] : z;
  };
  // The zones that cut a column's lane: those of the lines beside a seen column (a side's one line cuts nothing).
  const zones = lanes.filter((l) => isNewColumn(l) && !isOneLine(l)).flatMap(zoneOf);
  const withRail = (["left", "right"] as const).some((s) => railDrawn(seen.rails[s]));
  count(withRail ? "windows with a drawn rail" : "windows with no drawn rail");
  const base = BASE[w.name];
  if (!base) failed("base", `${w.name}: not in the fixture`);

  // 1. Hit where offered: beside a seen column, only where `targets()` offers the line; a side's one line over its drawn
  // box (its `rect`), less the drawn rail, exactly.
  for (const l of lanes.filter(isNewColumn)) {
    count(`lanes on the ${l.id.split(":")[1]}`);
    if (isOneLine(l)) {
      count("clause 1 lanes of a side's one line");
      const want = railLess([l.rect], sideOf(l));
      const area = (rs: readonly Rect[]): number => rs.reduce((s, r) => s + r.width * r.height, 0);
      const rail = seen.rails[sideOf(l)];
      const onRail = railDrawn(rail) && l.hits.some((h) => overlap(h, rail.rect));
      if (Math.abs(area(want.length === 0 ? [l.rect] : want) - area(l.hits)) > 1 || onRail) failed("1", `${w.name} | ${l.id}: hits ${l.hits.map(fmt).join(" ")}, its box less the rail ${want.map(fmt).join(" ")}`);
      continue;
    }
    for (const h of l.hits)
      for (const p of grid(h, 2, 23)) {
        count("clause 1 points");
        if (!l.spots.some((s) => piecesOf(s.target).some((x) => inside(x, p)))) failed("1", `${w.name} | ${l.id} ${fmt(h)} at ${p.x},${p.y}`);
      }
  }
  // 2. Not shrunk too far; 3, its first half; and the points where two lanes are hit, by kind and width.
  for (const t of lines)
    for (const h of piecesOf(t))
      for (const p of grid(h, 1, 23)) {
        const over = hitAt(p);
        const own = laneOf(t.id);
        if (own && !inside(own.rect, p)) {
          // Outside the line's lane's rect: 26.12.13 hit no lane there.
          count("clause 3 points of a line's zone outside its lane's rect");
          if (over.length !== 0) failed("3", `${w.name} | ${t.id} at ${p.x},${p.y}, outside its lane's rect: lanes ${over.map((o) => o.id).join("+")}`);
          continue;
        }
        // (A side's one line cuts nothing: under its zone the lane of a column that draws nothing lies too, as in 26.12.13.)
        const oneLine = !!own && isOneLine(own);
        count(oneLine ? "clause 3 points in a side's one line's zone" : "clause 3 points in a line's zone");
        if (oneLine ? !over.includes(own) || over.some((o) => o !== own && !isColumn(o.id)) : over.length !== 1 || over[0] !== own) failed("3", `${w.name} | ${t.id} at ${p.x},${p.y}: lanes ${over.map((o) => o.id).join("+") || "none"}`);
        const k = pick(p);
        const l = k.startsWith("column:") ? laneOf(k) : undefined;
        if (k.startsWith("column:") && (!l || inside(l.rect, p))) {
          count("clause 2 points");
          if (!l || !hitIn(l, p)) failed("2", `${w.name} | ${k} at ${p.x},${p.y}: its lane ${l ? fmt(l.rect) : "missing"}`);
        }
        if (over.length > 1) {
          const kind = over.map((o) => (isNewColumn(o) ? "new column" : /^rail:/.test(o.id) ? "rail" : "edge")).sort().join(" + ");
          const key = `${kind}, ${w.group}`;
          (twoLanes.get(key) ?? twoLanes.set(key, new Set()).get(key)!).add(w.name);
        }
      }
  // 3, its second half: where `targets()` picks a column's gap, the column's lane is hit.
  for (const l of lanes.filter((x) => !isNewColumn(x) && isColumn(x.id)))
    for (const p of grid(l.rect, 4, 17)) {
      const k = pick(p);
      const owner = laneOf(k);
      if (owner !== l) continue;
      count("clause 3 points on a column's gap");
      if (!hitIn(l, p)) failed("3", `${w.name} | ${l.id} at ${p.x},${p.y}: picks ${k}, its lane not hit`);
    }
  // 8. Shape, and 4 and 9: only a column's lane is cut, exactly by the zones inside it.
  for (const l of lanes) {
    const hs = l.hits;
    if (hs.length === 0 || hs.some((h) => !within(h, l.rect)) || hs.some((h, i) => hs.some((g, j) => j > i && overlap(h, g)))) failed("8", `${w.name} | ${l.id}: hits ${hs.map(fmt).join(" ")} in ${fmt(l.rect)}`);
    const name = nameOf(l);
    if (base && base.rects[name] !== fmt(l.rect)) {
      // Where two lines shared a lane (SHARED), that lane's rect is the outline of its lines' rects now, and the line that
      // had no lane of its own had no rect.
      const was = l.spots.map((s) => base.lines[s.target.id]);
      const outline = (b: { rect: string; lane: string }): string => {
        const rs = lanes.filter((x) => isNewColumn(x) && x.spots.some((s) => base.lines[s.target.id]?.lane === b.lane || !base.lines[s.target.id])).map((x) => x.rect);
        const x0 = Math.min(...rs.map((r) => r.x));
        const y0 = Math.min(...rs.map((r) => r.y));
        return fmt({ x: x0, y: y0, width: Math.max(...rs.map((r) => r.x + r.width)) - x0, height: Math.max(...rs.map((r) => r.y + r.height)) - y0 });
      };
      if (SHARED.includes(w.name) && isNewColumn(l) && was.every((b) => !b)) count("clause 8 rects of lines that had no lane");
      else if (SHARED.includes(w.name) && isNewColumn(l) && was.every((b) => b && b.rect === outline(b))) count("clause 8 rects of lines that shared a lane, its rect their outline");
      else failed("8", `${w.name} | ${name}: rect ${base.rects[name] ?? "none"} -> ${fmt(l.rect)}`);
    }
    if (isNewColumn(l)) continue;
    const inZones = zones.filter((z) => overlap(z, l.rect));
    const cut = inZones.length > 0 && isColumn(l.id);
    if (!cut) {
      if (hs.length !== 1 || fmt(hs[0]) !== fmt(l.rect)) failed("4", `${w.name} | ${l.id}: hits ${hs.map(fmt).join(" ")}, rect ${fmt(l.rect)}`);
      continue;
    }
    count("cut lanes");
    if (hs.length > 1) count("cut lanes hit in more than one rect");
    // 9. Exactly the rect less the zones: by area, and at points.
    const want = inZones.reduce<Rect[]>((ps, z) => ps.flatMap((p) => subtract(p, z)), [l.rect]).filter((p) => p.width > EPS && p.height > EPS);
    const area = (rs: readonly Rect[]): number => rs.reduce((s, r) => s + r.width * r.height, 0);
    if (Math.abs(area(want) - area(hs)) > 1) failed("9", `${w.name} | ${l.id}: hit area ${area(hs).toFixed(0)}, rect less zones ${area(want).toFixed(0)}`);
    for (const p of grid(l.rect, 3, 13)) {
      count("clause 9 points");
      const z = inZones.some((x) => inside(x, p) && p.x > x.x && p.x < x.x + x.width && p.y > x.y && p.y < x.y + x.height);
      const edge = inZones.some((x) => Math.abs(p.x - x.x) < 0.6 || Math.abs(p.x - x.x - x.width) < 0.6 || Math.abs(p.y - x.y) < 0.6 || Math.abs(p.y - x.y - x.height) < 0.6);
      if (!edge && hitIn(l, p) === z) failed("9", `${w.name} | ${l.id} at ${p.x},${p.y}: hit ${hitIn(l, p)}, in a zone ${z}`);
    }
  }
  // 5 and the identity against 26.12.13.
  if (base) {
    const titled = TITLED[w.name];
    if (marksOf(d.drag) !== (titled ?? base.marks) && !SHARED.includes(w.name)) failed("5", `${w.name}: marks`);
    if (titled !== undefined && !Object.entries(seen.items).some(([id, it]) => it.fixed && !it.inMenu && it.rect.width > lib.reservedRect(w.state, seen, id).width + 0.5)) failed("5", `${w.name}: no grown fixed item, its marks pinned apart`);
    const now: Partial<ReturnType<typeof linesOf>> = linesOf(d.drag);
    for (const [id, b] of Object.entries(base.lines)) {
      const n = now[id];
      if (n?.band !== b.band) failed("5", `${w.name} | ${id}: band ${b.band} -> ${n?.band ?? "none"}`);
      const t = lines.find((x) => x.id === id);
      const line = t ? lineOf.get(t.id) : undefined;
      const want = line ? (line.column === null ? `column:${line.side}:$` : `column:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`) : "?";
      const kept = b.lane === want;
      count(kept ? "ids kept" : b.lane.endsWith(":$") ? "ids that were the shared fallback" : "ids that named another column or side");
      if (kept && (n?.lane !== b.lane || n.spot !== b.spot)) failed("identity", `${w.name} | ${id}: ${b.lane} ${b.spot} -> ${n?.lane ?? "none"} ${n?.spot ?? ""}`);
    }
    for (const t of lines) if (!base.lines[t.id]) count("ids of lines that had no lane");
  }
  // Identity: every line is its own lane.
  const ids = new Set<string>();
  const spots = new Set<string>();
  for (const t of lines) {
    const ls = lanes.filter((l) => l.spots.some((s) => s.target.id === t.id));
    const l = ls[0];
    if (ls.length !== 1 || !l) {
      failed("identity", `${w.name} | ${t.id}: ${ls.length} lanes`);
      continue;
    }
    const sp = l.spots.find((s) => s.target.id === t.id)!;
    if (ids.has(l.id) || spots.has(sp.id) || l.spots.length !== 1) failed("identity", `${w.name} | ${t.id}: lane ${l.id} or spot ${sp.id} shared`);
    ids.add(l.id);
    spots.add(sp.id);
    const line = lineOf.get(t.id);
    const want = line ? (line.column === null ? `column:${line.side}:$` : `column:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`) : "?";
    if (l.id !== want || sp.id !== `${want}/line`) failed("identity", `${w.name} | ${t.id}: lane ${l.id}, spot ${sp.id}, want ${want}`);
    if (!l.hits.every((h) => piecesOf(t).some((z) => overlap(h, z) || within(h, z))) || !hitIn(l, { x: t.hit.x + t.hit.width / 2, y: t.hit.y + t.hit.height / 2 })) failed("identity", `${w.name} | ${t.id}: hit ${l.hits.map(fmt).join(" ")} off its zone ${fmt(t.hit)}`);
    const lands = t.after({ x: 0, y: 0 }).layout.items[w.dragged]?.rect;
    if (!lands || fmt(lands) !== fmt(sp.landing)) failed("identity", `${w.name} | ${t.id}: lands ${fmt(sp.landing)}, its target ${fmt(lands)}`);
  }
  // Reported: `targets()` inside the held panel's own place.
  const own = seen.items[w.dragged]?.rect;
  if (own)
    for (const p of grid(own, 4, 17)) {
      const k = pick(p);
      if (k === "stay") continue;
      const kind = k === "float" ? "float" : k.split(":")[0]!;
      (notHome.get(kind) ?? notHome.set(kind, new Set()).get(kind)!).add(w.name);
    }
  if (!base) continue;
  // 6 and the reach bar: the walks onto each line.
  for (const [name, rests] of walksOf(lib, w, d)) {
    const b = base.walks[name];
    if (!b) {
      failed("6", `${w.name} | ${name}: not in the fixture`);
      continue;
    }
    const line = name.split(" from ")[0]!;
    const bShown = unruns(b.shown);
    const bCommit = unruns(b.commit);
    const nb = bShown.filter((s) => s === line).length;
    const nh = rests.filter((r) => r.shown === line).length;
    count("walks");
    count("resting points", rests.length);
    count("resting points showing the line, 26.12.13", nb);
    count("resting points showing the line, now", nh);
    // A side's one line: 26.12.13's count (its reach there was the right one); a line beside a column: the smaller of
    // that and two thirds of the zone.
    const oneLine = lines.some((t) => t.id === line && lineOf.get(t.id)?.column === null);
    const bar = oneLine ? nb : Math.min(nb, Math.ceil((2 * rests.length) / 3));
    reachBars.push(nh - bar);
    if (oneLine) count("reach: walks onto a side's one line");
    count(bar < nb ? "reach: walks whose bar is two thirds of the zone" : "reach: walks whose bar is 26.12.13's count");
    if (nh === bar) count("reach: walks at the bar");
    if (nh < bar) failed("reach", `${w.name} | ${name}: ${nh} of ${rests.length}, 26.12.13 ${nb}, bar ${bar}`);
    rests.forEach((r, i) => {
      if (r.commit === bCommit[i]) return;
      count("commits that changed");
      if (offers(r)) return void count("commits that changed toward the pick");
      const kind = `${bCommit[i]?.startsWith("float") ? "float" : bCommit[i]?.split(":")[0]} -> ${r.commit.startsWith("float") ? "float" : r.commit.split(":")[0]}, picks ${r.picks.split(":")[0]}`;
      otherDiffs.set(kind, (otherDiffs.get(kind) ?? 0) + 1);
      if (nh < bar) failed("6", `${w.name} | ${name} at x ${r.x}: ${bCommit[i]} -> ${r.commit}, picks ${r.picks}, the walk under the reach bar`);
    });
  }
  // The seam points of this window, each checked: in the column, within `depth` of a line's zone, two lanes under it in
  // 26.12.13; its frame now the column's own, open and pending on the column. A walk carries a difference on only past
  // a listed point that passes: the index of its frame there (-1: none).
  const listed = SEAM_POINTS.map((s, i) => ({ ...s, i })).filter((s) => s.window === w.name);
  const passes = (log: readonly { p: Point; f: LandingFrame }[]): number =>
    log.findIndex(({ p, f }) =>
      listed.some((s) => {
        if (Math.abs(p.x - s.x) > 0.01 || Math.abs(p.y - s.y) > 0.01) return false;
        seamMet.add(s.i);
        const column = lanes.find((l) => l.id === s.column);
        const twoBefore = Object.values(base.rects).filter((r) => inside(parseRect(r), p)).length >= 2;
        const ok = !!column && inside(column.rect, p) && zones.some((z) => gap(z, p) <= DEPTH) && twoBefore && f.region === "open" && f.pending === s.column;
        if (!ok) failed("seam", `${w.name} | listed seam point ${s.x.toFixed(1)},${s.y.toFixed(1)} fails its check (region ${f.region}, pending ${f.pending ?? "-"}, two lanes before ${twoBefore})`);
        return ok;
      }),
    );
  // The seam.
  const seamRec = recorder();
  for (const [name, rests] of seamWalksOf(lib, w, d, seamRec.create)) {
    const log = seamRec.logs.shift() ?? [];
    const b = base.seams[name];
    if (b === undefined) {
      failed("seam", `${w.name} | ${name}: not in the fixture`);
      continue;
    }
    const bs = unruns(b);
    const from = passes(log);
    rests.forEach((r, i) => {
      const far = r.fromZone > DEPTH;
      // (Where 26.12.13 showed a new-column line inside the column, its lane lay over the column: that is what changed.)
      if (bs[i]?.startsWith("column:")) return void count(r.shown === bs[i] ? "seam points still showing a line" : "seam points that showed a line over the column");
      count(far ? "seam points farther than depth" : "seam points nearer");
      if (r.shown === bs[i]) return;
      // The rest's last frame in the walk: after the listed point, the difference is carried on.
      let at = -1;
      log.forEach((e, k) => void (Math.abs(e.p.x - r.x) < 1e-6 ? (at = k) : 0));
      if (from >= 0 && at > from) {
        const p = log[from]!.p;
        carriedOn.push(`${w.name} | ${name}: after ${p.x.toFixed(1)},${p.y.toFixed(1)}, at x ${r.x}: ${bs[i]} -> ${r.shown}, commits ${r.commit}, picks ${r.picks}`);
        count("seam points that differ past a listed seam point");
        // What a release commits there stays under clause 6.
        const kind = `after a seam point -> ${r.commit.startsWith("float") ? "float" : r.commit.split(":")[0]}, picks ${r.picks.split(":")[0]}`;
        if (!offers(r)) otherDiffs.set(kind, (otherDiffs.get(kind) ?? 0) + 1);
      } else if (far) {
        // The seam clause's check, given with the failure: in the column, the nearest line's zone, the lanes under it in
        // 26.12.13.
        const at = log.find((e) => Math.abs(e.p.x - r.x) < 1e-6)?.p;
        const column = lanes.find((l) => name.endsWith(` across ${l.id}`));
        const check = at ? `in the column ${!!column && inside(column.rect, at)}, nearest zone ${Math.min(...zones.map((z) => gap(z, at))).toFixed(1)} px, lanes before ${Object.entries(base.rects).filter(([, s]) => inside(parseRect(s), at)).map(([k]) => k).join("+") || "none"}` : "no frame";
        failed("seam", `${w.name} | ${name} at x ${r.x} (${r.fromZone.toFixed(1)} px from the zone): ${bs[i]} -> ${r.shown} (${check})`);
      }
      else count("seam points nearer that differ");
    });
  }
  // The rule over a refused place: where the lanes under the pointer are 26.12.13's, its frames (but past a listed seam
  // point); where they changed, counted by kind, and none strands a slow pointer.
  const probeRec = recorder();
  const { blocked, refused } = d.drag.regions;
  // The allowance "pending past the corner hold": the last frame keeps the held lane with no spot and no landing, and
  // names a pending lane that is another lane the point lies in, whose rect touches the held lane's, past `exit + path`
  // from the held lane's hit area, and not along one of the pending lane's own refused stretches. The same holds on
  // every still frame that has no spot and no landing: the same held lane, the same pending lane, so a pending that
  // comes late (or goes) is no part of it, whatever the frames' digest without pending says.
  const pendingPastHold = (log: readonly { p: Point; f: LandingFrame }[]): boolean => {
    const last = log[log.length - 1];
    if (!last || last.f.region !== "refused" || !last.f.lane || last.f.spot !== null || last.f.landing !== null || !last.f.pending) return false;
    const held = lanes.find((l) => l.id === last.f.lane);
    const q = lanes.find((l) => l.id === last.f.pending);
    if (!held || !q || q.id === held.id || !hitIn(q, last.p) || !meets(q.rect, held.rect)) return false;
    if (Math.min(...hitsOf(held).map((r) => gap(r, last.p))) <= PAST_HOLD) return false;
    if (overRefusedStretch(q, last.p)) return false;
    // The still frames: the last `STILL` of the log (the probe's slow rest, as `probesOf` plays it).
    return log.slice(-STILL).every(({ f }) => f.spot !== null || f.landing !== null || (f.region === "refused" && f.lane === held.id && f.pending === q.id));
  };
  for (const p of probesOf(d, probeRec.create)) {
    const log = probeRec.logs.shift() ?? [];
    const allowed = pendingPastHold(log);
    // Frames over a refused place, in exactly one lane, that the rule leaves because the place lies within the lane's
    // `rect`; and of those, any that names a pending lane while a release lands nowhere.
    for (const [i, { p: at, f }] of log.entries()) {
      // After a slow step: the pointer still since the frame before.
      const prev = log[i - 1]?.p;
      if (!prev || prev.x !== at.x || prev.y !== at.y) continue;
      const under = lanes.filter((l) => hitIn(l, at));
      const over = [...blocked, ...refused].filter((r) => inside(r, at));
      if (under.length !== 1 || over.length === 0 || f.lane === under[0]!.id) continue;
      const o = under[0]!.rect;
      if (!over.every((r) => within(r, { x: o.x - 1, y: o.y - 1, width: o.width + 2, height: o.height + 2 }))) continue;
      count("refused frames in one lane left by within");
      if (f.pending && !f.landing) count(`refused frames in one lane left by within, pending with no landing, ${base.probes[p.name]?.lanes === p.lanes ? "lanes as in 26.12.13" : "lanes changed"}`);
    }
    const b = base.probes[p.name];
    if (!b) {
      failed("refused", `${w.name} | ${p.name}: not in the fixture`);
      continue;
    }
    count("probes");
    if (b.entered) count("probes where a lane was entered");
    if (allowed) {
      count("probes with pending past the corner hold");
      allowedNames.add(`${w.name} | ${p.name}`);
    }
    if (b.lanes !== p.lanes) {
      // The lanes changed: by kind, what was entered before and what is entered now; the last frame (after the slow
      // rest) never names a pending lane while a release there lands nowhere.
      const kind = `probes whose lanes changed (${b.lanes.split("+").length} before, ${p.lanes.split("+").filter(Boolean).length} now), entered ${b.entered} -> ${p.entered}`;
      count(kind);
      const last = log[log.length - 1]?.f;
      if (last?.pending && !last.landing && !allowed) failed("refused", `${w.name} | ${p.name}: lanes ${b.lanes} -> ${p.lanes}, pending ${last.pending} with no landing after a slow step`);
      continue;
    }
    count("probes with 26.12.13's lanes");
    if (b.frames === p.frames) continue;
    // The allowance: 26.12.13's frames with the pending lane left out (the lanes are as they were, so nothing else differs).
    if (allowed && b.bare === p.bare) continue;
    if (passes(log) >= 0) count("probes that differ past a listed seam point");
    else failed("refused", `${w.name} | ${p.name}: frames differ (lanes ${p.lanes}; entered ${b.entered} -> ${p.entered})`);
  }
}

describe("a new column's lane is hit on its line", () => {
  it("the property is not vacuous", () => {
    // eslint-disable-next-line no-console -- the property's counts, printed for whoever reads the test log
    console.log(JSON.stringify(counts, null, 1));
    // eslint-disable-next-line no-console -- reported, not asserted
    console.log(
      [
        ...[...twoLanes].map(([k, v]) => `two lanes hit: ${k}: ${v.size} windows`),
        ...[...notHome].map(([k, v]) => `targets() picks ${k} inside the held panel's own place: ${v.size} windows`),
        ...[...otherDiffs].map(([k, v]) => `commits changed, not toward the pick: ${k}: ${v}`),
        `reach: resting points showing the line above the bar, least ${Math.min(...reachBars)}, median ${[...reachBars].sort((a, b) => a - b)[reachBars.length >> 1]}`,
        ...carriedOn.map((s) => `seam, carried on: ${s}`),
      ].join("\n"),
    );
    expect(counts.windows ?? 0).toBeGreaterThan(600);
    expect(counts["host windows"] ?? 0, "host-shaped windows").toBeGreaterThan(20);
    expect([counts["windows with a drawn rail"] ?? 0, counts["windows with no drawn rail"] ?? 0, counts["lanes on the left"] ?? 0, counts["lanes on the right"] ?? 0].every((n) => n > 20), JSON.stringify(counts)).toBe(true);
    expect(
      ["clause 1 points", "clause 1 lanes of a side's one line", "reach: walks onto a side's one line", "clause 2 points", "clause 3 points in a line's zone", "clause 3 points on a column's gap", "clause 9 points", "cut lanes", "walks", "seam points farther than depth", "probes with 26.12.13's lanes", "probes where a lane was entered", "probes with pending past the corner hold"].every((k) => (counts[k] ?? 0) > 0),
      JSON.stringify(counts),
    ).toBe(true);
    // Exactly these, so the allowance cannot widen silently: 60 distinct probes, each met twice (the window sweep lists each of them twice).
    expect(allowedNames.size, "distinct probes (window and name) the allowance covers").toBe(60);
    expect(counts["probes with pending past the corner hold"], "probes (window and name) the allowance covers").toBe(120);
    expect(counts["cut lanes hit in more than one rect"] ?? 0, "a cut leaves more than one piece somewhere").toBeGreaterThan(0);
    expect(counts["clause 3 points of a line's zone outside its lane's rect"] ?? 0, "zone pieces outside the lane's rect").toBeGreaterThan(0);
    expect([...seamMet].sort(), "every listed seam point is met").toEqual(SEAM_POINTS.map((_, i) => i));
    // Clause 8 matches by line in each SHARED window: the lane two lines shared, and the line that had none.
    expect([counts["clause 8 rects of lines that shared a lane, its rect their outline"], counts["clause 8 rects of lines that had no lane"]], "clause 8's SHARED windows").toEqual([SHARED.length, SHARED.length]);
  });
  it.each([
    ["1", "hit where offered"],
    ["2", "not shrunk too far"],
    ["3", "one lane in a line's zone, the column's on its gaps"],
    ["4", "only a column's lane is cut"],
    ["5", "marks stay"],
    ["6", "changes go toward the pick"],
    ["8", "shape"],
    ["9", "the cut is exact"],
    ["identity", "every line is its own lane"],
    ["reach", "the reach bar"],
    ["seam", "the seam"],
    ["refused", "over a refused place, the frames are 26.12.13's where its lanes are, and none strands a slow pointer where they changed"],
    ["base", "every window is in the fixture"],
  ])("clause %s: %s", (clause, what) => {
    expect((fail[clause] ?? []).slice(0, 20), `${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
  });
});
