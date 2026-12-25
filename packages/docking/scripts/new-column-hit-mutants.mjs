/**
 * The rule "A new column's lane is hit on its line" (src/lanes/zones.ts: `newColumnHit`, `lessZones`, `columnLaneId`; and
 * `@n-uf/motion`'s landing model reading a lane's `hits`, src/drag/landing/lanes.ts, and choosing a lane by them,
 * src/drag/landing/choose.ts) and its property, with its red controls: each mutant breaks one part of the rule, and a
 * named assertion has to fail on it: of test/new-column-hit.test.ts, of test/lanes.test.ts ("away and back is home"), or of motion's test/landing-lane-hits.test.ts. Run with the repository's
 * mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/new-column-hit-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/new-column-hit-mutants.mjs 3 6                these
 *   node scripts/new-column-hit-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/new-column-hit-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/new-column-hit.test.ts";
const lane = "src/lanes/lane.ts";
const build = "src/lanes/build.ts";
const zones = "src/lanes/zones.ts";
const MOTION = "packages/motion";
const M = "test/landing-lane-hits.test.ts";
/** Motion's lane geometry (what a lane's hit area is) and the lane a sample holds (its gates, the corner hold). */
const laneGeometry = "src/drag/landing/lanes.ts";
const choose = "src/drag/landing/choose.ts";

const HITS = "  const laneHits = newColumnHit(list, seen, laneRect) ?? [laneRect];";
const KIND = '  if (place?.kind !== "column") return undefined;';
const RAIL = "  return lessRail(hits, seen.rails[place.side], drawn);";
const PIECES = "  return pieces.length === 0 ? [drawn] : pieces;";
const NO_RAIL = "  const pieces = (railDrawn(rail) ? rects.flatMap((h) => subtract(h, rail.rect)) : rects).filter((p) => p.width > EPS && p.height > EPS);";
const SETTLE = "settle(l, seen, state, dragged, built, options.emptyLanes, laneRectOver(byLane.get(l.id)!, seen, marking).rect)";
const ZONES = "? lineZone(list!, seen, l.rect) : [];";
const OTHERS = "    const others = regions.lanes.filter((l) => l.id !== held.id && inLane(l, p) && !(far && overRefusedStretch(l, p)));";
const ENTER_OVER_REFUSED = "      if ((gate(l) || overRefused(l)) && (!entered || deep > depthIn(entered, p, regions.stage))) entered = l;";
// The lane list as cut by the lines' zones (`lessClosedBands` then takes the side's one line off a closed band).
const CUT_ONLY = "    settled.map((l) => (halves.has(l.id) ? lessZones(l, zones) : l)),";
const CUT = "ps.flatMap((p) => subtract(p, z))";
const KEPT = "  return pieces.length === 0 ? lane : { ...lane, hits: pieces };";
const KEY_LINE = "  if (!line) return id;";
const KEY = '  return line.column === null ? `column:${line.side}:$` : `column:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`;';
const HITS_OF = "const hitsOf = (lane: LandingLane): readonly Rect[] => (lane.hits && lane.hits.length > 0 ? lane.hits : [lane.rect]);";
const NEAR = "const nearHits = (lane: LandingLane, p: Point, grow: number): boolean => hitsOf(lane).some((r) => inRect(r, p, grow));";
const DEPTH = "  if (!inLane(lane, p)) return 0;\n  const [lo, hi] = stretchAt(lane, p);";
const SEAM = "    if (a > hi + 1e-6) {";
const WITHIN =
  "  const within = (b: Rect, l: LandingLane): boolean => b.x >= l.rect.x - 1 && b.y >= l.rect.y - 1 && b.x + b.width <= l.rect.x + l.rect.width + 1 && b.y + b.height <= l.rect.y + l.rect.height + 1;";
const GATE =
  "  const gate = (l: LandingLane): boolean =>\n    (s.pathIn.get(l.id) ?? 0) >= gates.path || (depthIn(l, p, regions.stage) >= intoLane(l, p, gates.depth, laneShare) && step <= gates.stillSpeed && settled);";
const RECT_WITHIN = "b.x >= l.rect.x - 1 && b.y >= l.rect.y - 1 && b.x + b.width <= l.rect.x + l.rect.width + 1 && b.y + b.height <= l.rect.y + l.rect.height + 1";
const withinOf = (r) => `  const within = (b: Rect, l: LandingLane): boolean => { const h = ${r}; return b.x >= h.x - 1 && b.y >= h.y - 1 && b.x + b.width <= h.x + h.width + 1 && b.y + b.height <= h.y + h.height + 1; };`;

const MUTANTS = [
  { n: 1, what: "The band back in the hit rect: a new column's lane is hit where its box lands", patches: [[lane, HITS, "  const laneHits = [laneRect];"]], by: [T, /^hit where offered: /, /clause 1:/] },
  {
    n: 2,
    what: "Option B: only beside a drawn rail is a new column's lane hit on its line",
    patches: [[zones, KIND, '  if (place?.kind !== "column" || !railDrawn(seen.rails[place.side])) return undefined;']],
    by: [T, /^hit where offered: /, /clause 1:/],
  },
  { n: 3, what: "The marks clipped too: a lane's marks lie in its hits", patches: [[build, SETTLE, "settle(l, seen, state, dragged, built, options.emptyLanes, l.hits[0]!)"]], by: [T, /^marks stay: /, /clause 5:/] },
  {
    n: 4,
    what: "A side with a drawn rail skipped: there the band is hit",
    patches: [[zones, KIND, '  if (place?.kind !== "column" || railDrawn(seen.rails[place.side])) return undefined;']],
    by: [T, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 5,
    what: "Shrunk inside the zone: a pick of the line with no lane",
    patches: [[zones, PIECES, "  return pieces.length === 0 ? [drawn] : pieces.map((p) => ({ ...p, x: p.x + 3, width: Math.max(0, p.width - 6) }));"]],
    by: [T, /^not shrunk too far: /, /clause 2:/],
  },
  {
    n: 6,
    what: "Hits over the drop's layout, not the layout as seen",
    patches: [[zones, RAIL, "  return lessRail(hits, list[0]!.layout.rails[place.side], drawn);"]],
    by: [T, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 7,
    what: "The rail left in the lane: its rect and hits over the drawn rail, not 26.12.13's rect",
    patches: [
      [zones, NO_RAIL, "  const pieces = rects.filter((p) => p.width > EPS && p.height > EPS);"],
      [zones, "  if (!railDrawn(rail)) return r;", "  return r;"],
    ],
    by: [T, /^shape: /, /clause 8:/],
  },
  {
    n: 8,
    what: "The rule on a lane with an edge drawn as seen: it is hit only on its targets",
    patches: [
      [
        lane,
        HITS,
        "  const xs = list.flatMap((r) => [r.hit.x, r.hit.x + r.hit.width]);\n  const ys = list.flatMap((r) => [r.hit.y, r.hit.y + r.hit.height]);\n  const laneHits = newColumnHit(list, seen, laneRect) ?? (first.edge ? [rect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))] : [laneRect]);",
      ],
    ],
    by: [T, /^only a column's lane is cut: /, /clause 4:/],
  },
  { n: 9, what: "Keyed by the counted ring", patches: [[zones, KEY_LINE, "  return id;"]], by: [T, /^every line is its own lane: /, /clause identity:/] },
  { n: 10, what: "Keyed by the column alone, without its side", patches: [[zones, KEY, "  return line.column === null ? `column:${line.side}:$` : `column:${line.side}:${line.column}`;"]], by: [T, /^every line is its own lane: /, /clause identity:/] },
  { n: 11, what: "One shared fallback key for a line with no column beside it", patches: [[zones, KEY, '  return line.column === null ? "column:$" : `column:${line.side}:${line.column}${line.of === "inner" ? ":inner" : ""}`;']], by: [T, /^every line is its own lane: /, /clause identity:/] },
  { n: 12, what: "The column's lane left over the line's zone", patches: [[build, CUT_ONLY, "    settled,"]], by: [T, /^one lane in a line's zone, the column's on its gaps: /, /clause 3:/] },
  {
    n: 13,
    what: "The column cut by a place targets() does not offer as the line: where its box lands",
    patches: [[build, ZONES, "? [l.rect] : [];"]],
    by: [T, /^the cut is exact: /, /clause 9:/],
  },
  { n: 14, what: "The whole strip cut where the zone is shorter than the column", patches: [[zones, CUT,"ps.flatMap((p) => subtract(p, { ...z, y: lane.rect.y, height: lane.rect.height }))"]], by: [T, /^the cut is exact: /, /clause 9:/] },
  {
    n: 15,
    what: "Another kind of lane cut by a line's zone (with its reach): a rail or edge beside it",
    patches: [
      [
        build,
        CUT_ONLY,
        '    settled.map((l) => (halves.has(l.id) ? lessZones(l, zones) : byLane.get(l.id)?.[0]?.target.place.kind !== "column" ? lessZones(l, zones.map((z) => ({ x: z.x - 24, y: z.y - 24, width: z.width + 48, height: z.height + 48 }))) : l)),',
      ],
    ],
    by: [T, /^only a column's lane is cut: /, /clause 4:/],
  },
  {
    n: 16,
    what: "Only the largest piece of a cut lane kept",
    patches: [[zones, KEPT, "  return pieces.length === 0 ? lane : { ...lane, hits: [pieces.reduce((m, p) => (m.width * m.height >= p.width * p.height ? m : p))] };"]],
    by: [T, /^the cut is exact: /, /clause 9:/],
  },
  { n: 17, what: "The outline hit-tested: inside the cut is inside the lane", packagePath: MOTION, patches: [[laneGeometry, HITS_OF,"const hitsOf = (lane: LandingLane): readonly Rect[] => [lane.rect];"]], by: [M, /^hits: inside/, /inside the cut/] },
  {
    n: 18,
    what: "Depth to the outline: a still step beside the cut-out enters at once",
    packagePath: MOTION,
    patches: [[laneGeometry, DEPTH,"  if (!inLane(lane, p)) return 0;\n  const [lo, hi] = lane.axis === \"x\" ? [lane.rect.y, lane.rect.y + lane.rect.height] : [lane.rect.x, lane.rect.x + lane.rect.width];"]],
    by: [M, /^hits: depth/, /beside the cut/],
  },
  { n: 19, what: "Held within exit of the outline", packagePath: MOTION, patches: [[laneGeometry, NEAR, "const nearHits = (lane: LandingLane, p: Point, grow: number): boolean => inRect(lane.rect, p, grow);"]], by: [M, /^hits: hold/, /lets go past exit/] },
  { n: 20, what: "The seam between a lane's own hit rects read as a side", packagePath: MOTION, patches: [[laneGeometry, SEAM,"    if (a >= -Infinity) {"]], by: [M, /^hits: seam/, /no side/] },
  { n: 21, what: "Within the lane read as the hit rect the pointer is in", packagePath: MOTION, patches: [[choose, WITHIN, withinOf("hitAt(l, p)")]], by: [M, /^hits: within/, /lies within the lane/] },
  {
    n: 22,
    what: "Within the lane read as the outline of its hits",
    packagePath: MOTION,
    // (`hitsOf`, written out: lanes.ts keeps it to itself.)
    patches: [[choose, WITHIN, withinOf("(() => { const rs = l.hits && l.hits.length > 0 ? l.hits : [l.rect]; const x = Math.min(...rs.map((r) => r.x)); const y = Math.min(...rs.map((r) => r.y)); return { x, y, width: Math.max(...rs.map((r) => r.x + r.width)) - x, height: Math.max(...rs.map((r) => r.y + r.height)) - y }; })()")]],
    by: [M, /^hits: within/, /lies within the lane/],
  },
  {
    n: 23,
    what: "The pieces not clipped to the rect the lane is drawn in",
    patches: [[zones, "  const hits = list.flatMap((r) => r.target.hits ?? [r.hit]).map((h) => meet(h, drawn));", "  const hits = list.flatMap((r) => r.target.hits ?? [r.hit]);"]],
    by: [T, /^shape: /, /clause 8:/],
  },
  {
    n: 24,
    what: "The gate kept shut over a lane's own items: a slow rest there strands",
    // (A path out of the package: the landing model the docking property loads.)
    patches: [[`../motion/${choose}`, GATE, GATE.replace("    (s.pathIn", `    ![...regions.blocked, ...regions.refused].some((b) => inRect(b, p) && ${RECT_WITHIN}) && ((s.pathIn`).replace("&& settled);", "&& settled));")]],
    by: [T, /^over a refused place, /, /clause refused:/],
    bail: 0,
  },
  {
    n: 25,
    what: "Pending beyond the corner hold, with no held lane at all: a lane over a refused place is no longer entered at once, only pending",
    // (A path out of the package, as mutant 24: the landing model the docking property loads.) The allowance "pending past
    // the corner hold" covers only a last frame that keeps the held lane with no spot, past `exit + path`; this pending
    // (no lane held) lies outside it, so the probes' frames must differ from 26.12.13's and the property go red. (A
    // variant that made a touching lane pending near the held lane, its spot kept, survived: no probe reaches that.)
    patches: [[`../motion/${choose}`, ENTER_OVER_REFUSED, "      if (gate(l) && (!entered || deep > depthIn(entered, p, regions.stage))) entered = l;"]],
    by: [T, /^over a refused place, /, /clause refused:/],
    bail: 0,
  },
  {
    n: 26,
    what: "Pending past the corner hold late: no pending lane for the first 24 ms after a move there, while the held lane keeps no spot",
    // The allowance holds on every still frame (the same held lane, the same pending lane), not only the last: a pending
    // that comes after the first still frames differs from 26.12.13's frames in more than the pending lane's name.
    // (`s.last` is this sample by now, `s.moved` the last one that moved.)
    patches: [[`../motion/${choose}`, OTHERS, "    const others = regions.lanes.filter((l) => l.id !== held.id && inLane(l, p) && !(far && overRefusedStretch(l, p)) && !(far && s.moved && s.last!.t - s.moved.t < 24));"]],
    by: [T, /^over a refused place, /, /clause refused:/],
    bail: 0,
  },
];

// (Every test of the property runs on each mutant: its vacuity test comes first, and a mutant may break it too.)
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS.map((m) => ({ bail: 0, ...m })), property: T });
