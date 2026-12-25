/**
 * One answer at a pointer over a rail: the drag's lanes (`dockDrag(...).regions`, what a landing model reads) and
 * `targets()` (what a drag intent reads) decide the same thing at every sampled point of a side's rail for a tile of it
 * held: move to a place, stay (home, a refusal, a blocked place: a release there commits nothing), or float. A column
 * folded into a declared rail is drawn where its run of tiles lies, and the rest of the rail is the rail's: a place there
 * is home, not a spot of the held tile's column (decision 0002's rule, one answer).
 *
 * The windows are the declared-rail windows of `./rail-windows` (one and two folded columns, narrow too) and the sweep's
 * windows where the held item is a tile of a rail. A drawn rail owns its whole rect (less the held tile's own run), so
 * a new-column line's zone starts where the rail ends (the rest of the rail is home), and the lanes of a new column
 * give way to the rail as seen, in `targets()` and in the lanes alike. The exceptions are pending by name, each point
 * that disagrees (`./one-layout-pending`), and the sweep finds exactly those. The held tiles are dealt to two test
 * files, one after the other: `./one-layout-rail.test.ts` and `./one-layout-rail-b.test.ts`.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@n-uf/placement";
import { dockDrag, refusals, refusalTargets, solve, targets, type DockLayout, type DockRegions, type DockState } from "../src";
import { referencePick } from "../src/testing/host";
import { pendingIn, RAIL } from "./one-layout-pending";
import { sweepWindows } from "./one-layout-windows";
import { railTrayWindow, railWindow } from "./rail-windows";

type Lane = DockRegions["lanes"][number];

const inside = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** The decisions at `p`: what `targets()` picks and what the lanes say, as a place id, "stay" or "float". */
function decisions(s: DockState, held: string, previous: DockLayout | undefined, options: object, p: Point): { targets: string; lanes: string } {
  const opts = { ...options, ...(previous ? { previous } : {}) };
  const pick = referencePick([...targets(s, held, opts), ...refusalTargets(refusals(s, held, opts))] as never[], p) as { id: string; place?: { kind: string }; refuse?: true } | null;
  const t = !pick || pick.refuse || pick.place?.kind === "home" || pick.place?.kind === "none" ? "stay" : pick.place?.kind === "float" ? "float" : pick.id;
  const own = solve(s, previous ? { previous } : {}).items[held]!;
  const regions = dockDrag(s, held, { ...opts, grab: { x: own.rect.width / 2, y: own.rect.height / 2 } }).regions;
  // (The lanes the pointer is in: inside one of their `hits`; a lane's `rect` is where it is drawn.)
  const over = regions.lanes.filter((l) => l.hits.some((r) => inside(r, p)));
  const lane = (l: Lane): string => {
    const a = l.axis === "x" ? p.x : p.y;
    if (l.refused.some((r) => a >= r.along[0] && a <= r.along[1])) return "stay";
    const sp = l.spots.find((x) => a >= x.along[0] && a <= x.along[1]);
    return !sp ? "no spot" : sp.home ? "stay" : sp.target.id;
  };
  const open = inside(regions.content, p) && !regions.blocked.some((b) => inside(b, p)) && !regions.refused.some((b) => inside(b, p));
  return { targets: t, lanes: over.length === 0 ? (open ? "float" : "stay") : over.map(lane).join("+") };
}

/** One held tile of a rail, in one window. */
interface Win {
  readonly name: string;
  readonly s: DockState;
  readonly held: string;
  readonly previous?: DockLayout;
  readonly options: object;
}

/** Every window and held tile the property samples. */
function railWins(): Win[] {
  const wins: Win[] = [];
  for (const [name, o] of [
    ["one folded column", { rails: true }],
    ["three tiles", { rails: true, right: ["findings", "annotations", "marks"] }],
    ["two folded columns", { rails: true, outer: ["p1", "p2"] }],
    ["two folded columns of three and two", { rails: true, right: ["findings", "annotations", "marks"], outer: ["p1", "p2"] }],
    ["two folded columns, narrow", { rails: true, outer: ["p1", "p2"], width: 800, hand: [] }],
  ] as const) {
    const s = railWindow(o as never);
    for (const id of Object.keys(s.items)) if (solve(s).items[id]?.rail) wins.push({ name, s, held: id, options: {} });
  }
  // A narrow window whose right column (annotations, marks, and a tray of two toolbars) folds into the rail by width.
  {
    const s = railTrayWindow({ rails: true, width: 700, hand: [], right: ["annotations", "marks"] }, ["tools", "tools2"]);
    for (const id of Object.keys(s.items)) if (solve(s).items[id]?.rail) wins.push({ name: "tray column, narrow", s, held: id, options: {} });
  }
  for (const w of sweepWindows()) if (solve(w.state, { previous: w.previous }).items[w.dragged]?.rail) wins.push({ name: w.name, s: w.state, held: w.dragged, previous: w.previous, options: w.options });
  return wins;
}

/** The test files the held tiles are dealt to. */
const PARTS = 2;

/** The property over part `part` of the held tiles (from 0): every `PARTS`-th one. Each part holds the whole's floors. */
export function describeRailAnswers(part: number): void {
  describe(`one answer over a rail: the lanes and targets() decide the same (part ${part + 1} of ${PARTS})`, () => {
    const all = railWins();
    const wins = all.filter((_, i) => i % PARTS === part);
    /** Whether a pending case is one of these held tiles'. */
    const oneOf = (list: readonly Win[], k: string): boolean => list.some((w) => k.startsWith(`${RAIL} | ${w.name} | ${w.held} at x `));

    const disagree = new Set<string>();
    let points = 0;
    for (const w of wins) {
      const l = solve(w.s, w.previous ? { previous: w.previous } : {});
      for (const [side, rail] of Object.entries(l.rails)) {
        if (!rail.segments.some((g) => g.id === w.held)) continue;
        // Down the rail's middle and a little past either end, off the tiles' ends (1.37 px) so a point is in one tile only;
        // down both its sides (1 px in), within the rail: its sides are where a column line's zone meets it; and down the
        // columns 2 and 6 px either side of its inner side, where the rail meets what lies beside it.
        const mid = rail.rect.x + rail.rect.width / 2;
        const inner = side === "left" ? rail.rect.x + rail.rect.width : rail.rect.x;
        for (const x of [mid, rail.rect.x + 1, rail.rect.x + rail.rect.width - 1, inner - 6, inner - 2, inner + 2, inner + 6]) {
          const past = x === mid ? 20 : 0;
          // Runs of points down this line that disagree the same way, each named once.
          let run: { answer: string; first: number; last: number; n: number } | undefined;
          const close = (): void => {
            if (run) disagree.add(`${RAIL} | ${w.name} | ${w.held} at x ${x}, y ${run.first.toFixed(1)} to ${run.last.toFixed(1)} (${run.n}) | ${run.answer}`);
            run = undefined;
          };
          for (let y = Math.max(0, rail.rect.y - past) + 1.37; y < Math.min(w.s.stage.height, rail.rect.y + rail.rect.height + past); y += 3) {
            points++;
            const d = decisions(w.s, w.held, w.previous, w.options, { x, y });
            const answer = d.targets === d.lanes ? undefined : `targets ${d.targets}, lanes ${d.lanes}`;
            if (run && run.answer !== answer) close();
            if (answer) run = run ? { ...run, last: y, n: run.n + 1 } : { answer, first: y, last: y, n: 1 };
          }
          close();
        }
      }
    }
    it("the property is not vacuous", () => {
      expect(wins.length).toBeGreaterThan(15);
      expect(points).toBeGreaterThan(3000);
    });
    it("no disagreement but the pending ones, each run of points by name, and every pending one still there", () => {
      expect(pendingIn(RAIL).filter((k) => !oneOf(all, k)), "a pending case of no held tile").toEqual([]);
      expect([...disagree].sort()).toEqual(pendingIn(RAIL).filter((k) => oneOf(wins, k)).sort());
    });
  });
}
