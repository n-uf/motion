/**
 * A folded tile walked off its side rail into the open column beside it, where the column is flush with the rail (no
 * gutter between them): at every point the frame either shows a landing, or is not marked as within reach (no pending
 * lane, no Near guide). A frame that names a lane pending and draws its guides, yet lands nowhere, tells the hand "you
 * can drop here" while a release does nothing.
 *
 * The window is the flush give-way scene (B: no inset, no gutter) 820 px wide: the outer left column folded into the
 * left rail (its tile, `pages`, at the rail's top), the inner one (`annotations`) open beside it, both on one side. The
 * hand presses the tile, lifts it, walks to 30 px short of the point at the column's middle height (over the rail,
 * below the tile's own reach), comes along that height to the point in 2 px and then 1 px steps, and rests: a real
 * pointer's walk, frames every 8 ms while it rests.
 *
 * Known failures are pending by name (`PENDING`), each a point `<approach> | dx <dx>`: the test fails on a failure not
 * listed and on a listed one that passes (it has flipped: take it off the list). Approached from inside the column the
 * same points all land; approached from the rail, the first px of the column are pending but refused.
 */
import { createLandingModel, type LandingFrame } from "@n-uf/motion/drag";
import { describe, expect, it } from "vitest";
import { dockDrag, solve } from "../src";
import { sceneAt } from "./gives-way-last-scenes";
import { guided } from "./landing-model";

type Approach = "from the rail" | "from inside the column";

/** The frame at rest after the walk to the column's inner edge plus `dx`, at its middle height. */
function walk(approach: Approach, dx: number): { frame: LandingFrame; point: { x: number; y: number } } {
  const s = sceneAt("B", 820);
  const previous = solve(s);
  const own = previous.items.pages!.rect;
  const col = previous.items.annotations!.rect;
  const press = { x: own.x + own.width / 2, y: own.y + own.height / 2 };
  const drag = dockDrag(s, "pages", { previous, grab: { x: press.x - own.x, y: press.y - own.y } });
  const model = createLandingModel({ ...drag, preview: guided("near") });
  // (Half a px into px column `dx`, as a browser's pointer lies: a sample exactly on the seam x = col.x lies in the rail's
  // blocked rect and the lane at once, where the over-refused rule enters the lane at once, which hides the band.)
  const point = { x: col.x + dx + 0.5, y: col.y + col.height / 2 };
  const toward = approach === "from the rail" ? -1 : 1;
  let t = 0;
  let at = press;
  model.update(at, t);
  const go = (to: { x: number; y: number }, step: number, gap: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - at.x, to.y - at.y) / step));
    for (let i = 1; i <= n; i++) model.update({ x: at.x + ((to.x - at.x) * i) / n, y: at.y + ((to.y - at.y) * i) / n }, (t += gap));
    at = to;
  };
  go({ x: press.x + 6, y: press.y + 6 }, 3, 20);
  go({ x: point.x + toward * 30, y: point.y }, 14, 12);
  go({ x: point.x + toward * 3, y: point.y }, 2, 12);
  for (const k of [2, 1, 0]) model.update({ x: point.x + toward * k, y: point.y }, (t += 24));
  for (let i = 0; i < 56; i++) model.update(point, (t += 8));
  return { frame: model.frame, point };
}

/** Why the frame breaks the rule, or null: it shows a landing, or is not marked as within reach. */
function broken(f: LandingFrame): string | null {
  if (f.landing) return null;
  if (!f.pending && f.guides.length === 0) return null;
  return `region ${f.region}, pending ${f.pending ?? "none"}, guides ${f.guides.map((g) => g.lane).join("+") || "none"}, no landing`;
}

/**
 * Pending: the column's first px, entered from the rail. The lane is pending (the still gate wants `depth`, 8 px, from
 * the column's side that faces the rail) and the frame keeps the rail's "refused" (inside a lane not yet entered, the
 * region is what it was on the way in), so it draws the lane's Near guides and lands nowhere. A host in a real browser
 * sees the same band, dx 0 to 7.
 */
const PENDING: readonly string[] = [0, 1, 2, 3, 4, 5, 6, 7].map((dx) => `from the rail | dx ${dx}`);

describe("a folded rail tile walked into a column flush with its rail", () => {
  const failures = new Map<string, string>();
  let landed = 0;
  for (const approach of ["from the rail", "from inside the column"] as const)
    for (let dx = 0; dx <= 12; dx++) {
      const { frame } = walk(approach, dx);
      if (frame.landing) landed++;
      const why = broken(frame);
      if (why) failures.set(`${approach} | dx ${dx}`, why);
    }

  it("is not vacuous: every point but the pending ones lands (all 13 from inside the column)", () => {
    expect(landed).toBe(26 - PENDING.length);
  });
  it("shows a landing or no reach at every point, but the pending ones, by name", () => {
    expect([...failures].filter(([k]) => !PENDING.includes(k)).map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });
  it("every pending point still fails (one that passes has flipped: take it off the list)", () => {
    expect(PENDING.filter((k) => !failures.has(k))).toEqual([]);
  });
});
