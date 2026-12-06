/**
 * The property "A new column's lane is hit on its line": a new column's lane is hit only where `targets()` offers its
 * line; the place its box lands on is where its marks are drawn, never where it is hit. Every new-column line is its own
 * lane. Over the one-layout sweep's windows and the two host scenes at 700 to 1100 px (`./new-column-hit-windows`),
 * every side, with and without a drawn rail:
 *
 * 1. **Hit where offered:** at every point inside a new-column lane's hit rect, `targets()` offers one of that lane's
 *    targets (the point lies in its hit or one of its pieces).
 * 2. **Not shrunk too far:** at every point where `targets()` picks a new-column line, that line's lane is hit.
 * 3. **One lane beside a rail:** at every point of an open column beside a drawn rail that lies outside every line's
 *    zone, exactly one lane is hit, the column's. Inside a line's zone the lanes hit are the line's and the column's,
 *    and `targets()` picks the line. A point that fails is listed.
 * 4. **No other lane moves:** every lane that is not a new column's has the hit rect it has in 26.12.13.
 * 5. **Marks stay:** every lane's marks (at rest and with each spot held) and every line's band are 26.12.13's, but in
 *    the windows where two lines shared a lane (one more lane draws its marks there).
 * 6. **What lands stays:** on slow walks onto each line from either side, resting at each pixel of its zone, a release
 *    commits what `targets()` offers at that point; and what it commits is 26.12.13's, but in the windows where two
 *    lines shared a lane, listed with their count.
 * 7. **The pending runs come back:** the rail-corner runs are in the committed sweep (`./one-layout-sweep.test.ts`,
 *    its "one answer over a rail") and the column pin (`./one-layout-column-overlap.test.ts`), none pending.
 * 8. **Every line is its own lane:** every new-column line `targets()` offers is its own lane: no two lines share a lane
 *    key or a spot id, the lane is hit on that line's zone, and it lands what that target lands. Where 26.12.13's key
 *    named the column the line lies outside of, the key and the spot id are unchanged.
 *
 * Reported, not asserted: every point where two or more lanes are still hit, by kind, width and number of windows.
 *
 * 26.12.13's side is `fixtures/new-column-hit-base.json`, written from that release's source by
 * `scripts/new-column-hit/run.sh` (`NCH_TASK=fixture`) with `./new-column-hit-measure`, which this file reads too.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@n-uf/placement";
import * as lib from "../src";
import { railDrawn } from "../src/helpers";
import { columnLineOf } from "../src/targets/virtual";
import { commitsOf, dragOf, fmt, inside, isNewColumn, linesOf, marksOf, offers, otherLanes, pickerOf, walksOf } from "./new-column-hit-measure";
import { hitWindows } from "./new-column-hit-windows";

const here = dirname(fileURLToPath(import.meta.url));
type Base = { readonly lanes: string; readonly marks: string; readonly lines: Record<string, { band: string; lane: string; spot: string }>; readonly commits: Record<string, string> };
const BASE = (JSON.parse(readFileSync(join(here, "fixtures", "new-column-hit-base.json"), "utf8")) as { windows: Record<string, Base> }).windows;

/**
 * The windows where two lines shared a lane in 26.12.13: two new-column lines on either side of one column keyed alike
 * (`column:right:$`), one spot id for both, so the inner line had no spot and a release on it committed the outer one.
 */
const SHARED = ["two right columns, ring 0 holding p1, panel p2", "two right columns, ring 0 holding p1, panel p2, empty lanes as edges"];

const fail: Record<string, string[]> = {};
const failed = (clause: string, what: string): void => void (fail[clause] ??= []).push(what);
const counts: Record<string, number> = {};
const count = (k: string, n = 1): void => void (counts[k] = (counts[k] ?? 0) + n);
const twoLanes = new Map<string, Set<string>>();

/** Points over `r`: every `dx` px across x, every `dy` px down y, half a pixel in from the edges. */
function grid(r: Rect, dx: number, dy: number): Point[] {
  const out: Point[] = [];
  for (let x = r.x + 0.5; x < r.x + r.width; x += dx) for (let y = r.y + 0.5; y < r.y + r.height; y += dy) out.push({ x, y });
  return out;
}

for (const w of hitWindows()) {
  const d = dragOf(lib, w);
  if (!d) continue;
  count("windows");
  const seen = lib.solve(w.state, { previous: w.previous });
  const lanes = d.drag.regions.lanes;
  const lines = lib.targets(w.state, w.dragged, d.options).filter((t) => t.place.kind === "column");
  const pick = pickerOf(lib, w, d.options);
  const piecesOf = (t: { hit: Rect; hits?: readonly Rect[] }): readonly Rect[] => t.hits ?? [t.hit];
  const laneOf = (id: string) => lanes.find((l) => l.spots.some((s) => s.target.id === id));
  const hitAt = (p: Point) => lanes.filter((l) => inside(l.rect, p));
  const withRail = (["left", "right"] as const).some((s) => railDrawn(seen.rails[s]));
  count(withRail ? "windows with a drawn rail" : "windows with no drawn rail");

  // 1. Hit where offered.
  for (const l of lanes.filter(isNewColumn)) {
    count(`lanes on the ${l.id.split(":")[1]}`);
    for (const p of grid(l.rect, 2, 23)) {
      count("clause 1 points");
      if (!l.spots.some((s) => piecesOf(s.target).some((h) => inside(h, p)))) failed("1", `${w.name} | ${l.id} ${fmt(l.rect)} at ${p.x},${p.y}`);
    }
  }
  // 2. Not shrunk too far; and the points where two lanes are hit, by kind and width.
  for (const t of lines)
    for (const h of piecesOf(t))
      for (const p of grid(h, 1, 23)) {
        const k = pick(p);
        if (!k.startsWith("column:")) continue;
        count("clause 2 points");
        const l = laneOf(k);
        if (!l || !inside(l.rect, p)) failed("2", `${w.name} | ${k} at ${p.x},${p.y}: its lane ${l ? fmt(l.rect) : "missing"}`);
        const over = hitAt(p);
        if (over.length > 1) {
          const kind = over.map((o) => (isNewColumn(o) ? "new column" : /^rail:/.test(o.id) ? "rail" : "edge")).sort().join(" + ");
          const both = over.map((o) => o.rect).reduce((a, b) => ({ x: Math.max(a.x, b.x), y: 0, width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), height: 0 }));
          const key = `${kind}, ${Math.round(both.width)} px wide, ${w.group}`;
          (twoLanes.get(key) ?? twoLanes.set(key, new Set()).get(key)!).add(w.name);
        }
      }
  // 3. One lane beside a rail: each open column beside a side's drawn rail.
  for (const side of ["left", "right"] as const) {
    const rail = seen.rails[side];
    if (!railDrawn(rail)) continue;
    const inner = side === "left" ? rail.rect.x + rail.rect.width : rail.rect.x;
    for (const [id, e] of Object.entries(seen.edges)) {
      const edge = w.state.edges.find((x) => x.id === id);
      if (!edge || edge.side !== side || e.cross <= 0 || e.folded) continue;
      const outer = side === "left" ? e.rect.x : e.rect.x + e.rect.width;
      if (Math.abs(outer - inner) > 1) continue;
      count("columns beside a drawn rail");
      for (const p of grid(e.rect, 4, 17)) {
        count("clause 3 points");
        const ids = hitAt(p).map((l) => l.id).sort();
        const line = lines.find((t) => piecesOf(t).some((h) => inside(h, p)));
        if (!line) {
          if (ids.join("+") !== id) failed("3", `${w.name} | ${id} at ${p.x},${p.y}: lanes ${ids.join("+") || "none"}`);
          continue;
        }
        count("clause 3 points in a line's zone");
        const want = [id, laneOf(line.id)?.id ?? "?"].sort();
        if (ids.join("+") !== want.join("+") || pick(p) !== line.id) failed("3", `${w.name} | ${id} at ${p.x},${p.y} in ${line.id}'s zone: lanes ${ids.join("+")}, picks ${pick(p)}`);
      }
    }
  }
  // 4, 5 and the keys (8) against 26.12.13.
  const base = BASE[w.name];
  if (!base) failed("base", `${w.name}: not in the fixture`);
  else {
    if (otherLanes(d.drag) !== base.lanes) failed("4", w.name);
    const shared = SHARED.includes(w.name);
    if (marksOf(d.drag) !== base.marks && !shared) failed("5", `${w.name}: marks`);
    const now: Partial<ReturnType<typeof linesOf>> = linesOf(d.drag);
    for (const [id, b] of Object.entries(base.lines)) {
      const n = now[id];
      if (n?.band !== b.band) failed("5", `${w.name} | ${id}: band ${b.band} -> ${n?.band ?? "none"}`);
      // The base's key named the column this line lies outside of: kept, its spot id too.
      const t = lines.find((x) => x.id === id);
      const line = t ? columnLineOf(t.place) : undefined;
      const named = line?.of === "outer" && b.lane === `column:${line.side}:${line.column ?? ""}`;
      count(named ? "keys kept" : b.lane.endsWith(":$") ? "keys that were the shared `$`" : "keys that named another column or the inner side");
      if (named && (n?.lane !== b.lane || n.spot !== b.spot)) failed("8", `${w.name} | ${id}: ${b.lane} ${b.spot} -> ${n?.lane ?? "none"} ${n?.spot ?? ""}`);
    }
  }
  // 8. Every line is its own lane.
  const keys = new Set<string>();
  const spots = new Set<string>();
  for (const t of lines) {
    const ls = lanes.filter((l) => l.spots.some((s) => s.target.id === t.id));
    const l = ls[0];
    if (ls.length !== 1 || !l) {
      failed("8", `${w.name} | ${t.id}: ${ls.length} lanes`);
      continue;
    }
    const sp = l.spots.find((s) => s.target.id === t.id)!;
    if (keys.has(l.id) || spots.has(sp.id) || l.spots.length !== 1) failed("8", `${w.name} | ${t.id}: lane ${l.id} or spot ${sp.id} shared`);
    keys.add(l.id);
    spots.add(sp.id);
    const rail = seen.rails[(t.place as { side: "left" | "right" }).side];
    const zone = piecesOf(t).reduce((a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x), height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) }));
    const onZone = inside({ x: zone.x - 0.01, y: zone.y - 0.01, width: zone.width + 0.02, height: zone.height + 0.02 }, { x: l.rect.x, y: l.rect.y }) && l.rect.x + l.rect.width <= zone.x + zone.width + 0.01 && (!railDrawn(rail) || l.rect.x >= rail.rect.x + rail.rect.width - 0.01 || l.rect.x + l.rect.width <= rail.rect.x + 0.01);
    if (!onZone || !inside(l.rect, { x: t.hit.x + t.hit.width / 2, y: t.hit.y + t.hit.height / 2 })) failed("8", `${w.name} | ${t.id}: lane ${fmt(l.rect)} off its zone ${fmt(zone)}`);
    const lands = t.after({ x: 0, y: 0 }).layout.items[w.dragged]?.rect;
    if (!lands || fmt(lands) !== fmt(sp.landing) || sp.target.id !== t.id) failed("8", `${w.name} | ${t.id}: lands ${fmt(sp.landing)}, its target ${fmt(lands)}`);
  }
  // 6. What lands stays.
  const walks = walksOf(lib, w, d);
  for (const [name, rests] of walks)
    for (const r of rests) {
      count("clause 6 resting points");
      if (!offers(r)) failed("6", `${w.name} | ${name} at x ${r.x}: commits ${r.commit}, targets() picks ${r.picks}`);
    }
  if (base) {
    const now = commitsOf(walks);
    for (const [k, v] of Object.entries(base.commits)) if (now[k] !== v && !SHARED.includes(w.name)) failed("6", `${w.name} | ${k}: commits differ from 26.12.13's`);
    if (SHARED.includes(w.name)) count("clause 6 walks in shared-lane windows", Object.keys(base.commits).filter((k) => now[k] !== base.commits[k]).length);
  }
}

describe("a new column's lane is hit on its line", () => {
  it("the property is not vacuous", () => {
    // eslint-disable-next-line no-console -- the property's counts, printed for whoever reads the test log
    console.log(JSON.stringify(counts, null, 1));
    // eslint-disable-next-line no-console -- the points where two lanes are still hit: reported, not asserted
    console.log([...twoLanes].map(([k, v]) => `two lanes hit: ${k}: ${v.size} windows`).join("\n"));
    expect(counts.windows ?? 0).toBeGreaterThan(600);
    expect([counts["windows with a drawn rail"] ?? 0, counts["windows with no drawn rail"] ?? 0, counts["lanes on the left"] ?? 0, counts["lanes on the right"] ?? 0].every((n) => n > 20), JSON.stringify(counts)).toBe(true);
    expect([counts["clause 1 points"] ?? 0, counts["clause 2 points"] ?? 0, counts["clause 3 points"] ?? 0, counts["clause 3 points in a line's zone"] ?? 0, counts["clause 6 resting points"] ?? 0].every((n) => n > 50), JSON.stringify(counts)).toBe(true);
  });
  it.each([
    ["1", "hit where offered"],
    ["2", "not shrunk too far"],
    ["3", "one lane beside a rail"],
    ["4", "no other lane moves"],
    ["5", "marks stay"],
    ["6", "what lands stays"],
    ["8", "every line is its own lane"],
    ["base", "every window is in the fixture"],
  ])("clause %s: %s", (clause, what) => {
    expect((fail[clause] ?? []).slice(0, 20), `${what}: ${(fail[clause] ?? []).length} failures`).toEqual([]);
  });
});
