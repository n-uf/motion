/**
 * The property "A refused place never strands a slow pointer": a folded rail tile walked off its empty side rail (a
 * place that takes nothing) into the open column beside it. Refusal holds no lane shut: while what the pointer was on
 * the way in is refused and it is inside exactly one lane, that lane is entered on the first slow step that ends in it.
 *
 * Swept over `./refused-entry-walks` (hosts flush, with a blocked gutter and with an open gutter, rail left and right,
 * three heights, steps of 1, 3 and 7 px, the walks named there). "Before" is the landing model before the rule reached
 * past a refused place, recorded by `scripts/refused-entry/run.sh` into `fixtures/refused-entry-before.json`.
 *
 * 1. **No stranded frame.** After a slow step, wherever exactly one lane lies under the pointer, no frame names a pending
 *    lane while a release there lands nowhere.
 * 2. **It is the lane that lands.** From the first slow step that ends off the refused place inside exactly one lane, the
 *    frame shows that lane's landing, and a release commits what the frame shows.
 * 3. **Over the refused place, off every band:** refused, no pending lane, no guides.
 * 4. **A fly-through opens no room.** On a walk whose every step is faster than `stepSpeed` the frames are the ones
 *    before; so are the frames after the view moved (the first one's step unknown, a lift's; the gates start again,
 *    so the two slow steps after it are as before too).
 * 5. **Nothing else moves.** With an open gutter (the float lands there, so nothing is refused on the way in) every walk
 *    gives the frames before, and so does every walk from inside the column toward the rail.
 * And every frame with two or more lanes under the pointer is the one before.
 *
 * Known: the mirrored hosts (rail on the right, flush and with a blocked gutter) keep their stranded strip. There a second lane (the new-column
 * lane) lies over the whole open column, so the pointer is never inside exactly one lane and the rule picks none; it
 * waits on that lane's hit rect becoming its line. Those walks are listed by name (`KNOWN`): the test fails on a walk
 * that strands and isn't listed, and on a listed one that no longer strands (take it off the list).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLandingModel } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import { describe, expect, it } from "vitest";
import { compared, sweep, type Played } from "./refused-entry-walks";

const here = dirname(fileURLToPath(import.meta.url));
type Before = Record<string, { frames: number; all: string; twoLane: string; twoLaneCount: number; afterHide: string }>;
const before = JSON.parse(readFileSync(join(here, "fixtures", "refused-entry-before.json"), "utf8")) as Before;
const digest = (s: string): string => createHash("sha1").update(s).digest("hex").slice(0, 16);

const strictlyIn = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const within = (b: Rect, l: Rect): boolean => b.x >= l.x - 1 && b.y >= l.y - 1 && b.x + b.width <= l.x + l.width + 1 && b.y + b.height <= l.y + l.height + 1;
/**
 * The pointer over a refused place: a blocked or refused rect of the regions the model reads that reaches past every
 * lane the pointer is inside (an empty rail, a blocked gutter; not a column's own panel, which lies within its lane).
 */
const overRefused = (w: Played, p: Point): boolean => {
  const { blocked, refused, lanes } = w.scene.options.regions;
  const here = lanes.filter((l) => strictlyIn(l.rect, p));
  return [...blocked, ...refused].some((b) => strictlyIn(b, p) && !here.some((l) => within(b, l.rect)));
};

/** Known stranded walks: the mirrored hosts' (flush and blocked gutter), which wait on the new-column lane's hit rect (see above). */
const KNOWN: readonly string[] = (["flush right", "blocked-gutter right"] as const).flatMap((host) =>
  (["slow", "fast-then-slow", "out-back-out"] as const).flatMap((k) => (["top", "mid", "bottom"] as const).flatMap((h) => [1, 3, 7].map((s) => `${host} | ${k} | ${h} | ${s} px`))),
);

describe("a refused place never strands a slow pointer", () => {
  const walks = sweep(createLandingModel);
  const n = { clause1: 0, clause2: 0, clause2Walks: 0, clause3: 0, clause4: 0, clause5: 0, twoLane: 0, walks: walks.length };
  const stranded = new Map<string, string>();

  it("is the sweep it was recorded as (every walk, frame for frame)", () => {
    expect(Object.keys(before).sort()).toEqual(walks.map((w) => w.name).sort());
    for (const w of walks) expect(w.frames.length, `${w.name}: frames`).toBe(before[w.name]!.frames);
  });

  it("refused place, clause 1: no stranded frame after a slow step inside exactly one lane", () => {
    const bad: string[] = [];
    for (const w of walks)
      w.frames.forEach((x, i) => {
        // (After the view moved the gates start again: nothing was refused on the way in, and those frames are clause 4's.)
        if (x.afterHide) return;
        const strands = x.slow && !!x.f.pending && !x.f.landing;
        if (strands) stranded.set(w.name, `frame ${i} at ${x.p.x.toFixed(1)},${x.p.y.toFixed(1)}, ${x.lanes.length} lanes, pending ${x.f.pending}`);
        if (!x.slow || x.lanes.length !== 1) return;
        n.clause1++;
        if (strands) bad.push(`${w.name} frame ${i}: pending ${x.f.pending}, region ${x.f.region}, no landing`);
      });
    expect(bad.slice(0, 8), "refused place, clause 1").toEqual([]);
  });

  it("refused place, the known case: the stranded walks are the mirrored flush host's, by name", () => {
    expect([...stranded.keys()].filter((k) => !KNOWN.includes(k)).map((k) => `${k}: ${stranded.get(k)}`), "refused place, known: strands and is not listed").toEqual([]);
    expect(KNOWN.filter((k) => !stranded.has(k)), "refused place, known: listed and no longer strands (take it off the list)").toEqual([]);
  });

  it("refused place, clause 2: from the first slow step off the refused place inside exactly one lane, that lane lands", () => {
    const bad: string[] = [];
    for (const w of walks) {
      if (w.scene.host === "open-gutter" || !["slow", "fast-then-slow", "out-back-out"].includes(w.kind)) continue;
      // A known walk is checked too, but need not enter: its open column lies under two lanes, so the pointer is never
      // inside exactly one there and the clause has no frame to start from (any one-lane frame it has is held to it).
      const known = KNOWN.includes(w.name);
      // What it was on the way in is refused: set off every lane over a refused place, ended by a lane held or open space.
      let wayInRefused = false;
      let lane: string | null = null;
      let checked = 0;
      w.frames.forEach((x, i) => {
        if (lane && !x.lanes.includes(lane)) lane = null;
        if (!lane && wayInRefused && x.slow && x.lanes.length === 1 && !overRefused(w, x.p) && !x.f.lane) bad.push(`${w.name} frame ${i}: not entered`);
        if (!lane && wayInRefused && x.slow && x.lanes.length === 1 && !overRefused(w, x.p) && x.f.lane === x.lanes[0]) lane = x.lanes[0]!;
        if (lane) {
          checked++;
          const after = x.release();
          if (x.f.lane !== lane || !x.f.landing) bad.push(`${w.name} frame ${i}: lane ${x.f.lane}, landing ${!!x.f.landing}`);
          else if (!after?.landing || ["x", "y", "width", "height"].some((k) => Math.abs(after.landing![k as keyof Rect] - x.f.landing![k as keyof Rect]) > 0.5))
            bad.push(`${w.name} frame ${i}: the release commits ${x.releaseKind} landing elsewhere`);
        }
        if (x.lanes.length === 0 && !x.f.lane && x.f.region === "refused") wayInRefused = true;
        else if (x.f.lane || (x.lanes.length === 0 && x.f.region !== "refused")) wayInRefused = false;
      });
      n.clause2 += checked;
      if (checked > 0) n.clause2Walks++;
      else if (!known) bad.push(`${w.name}: no frame entered the lane`);
    }
    expect(bad.slice(0, 8), "refused place, clause 2").toEqual([]);
  });

  it("refused place, clause 3: over the refused place off every band, refused with no pending lane and no guides", () => {
    const bad: string[] = [];
    for (const w of walks)
      w.frames.forEach((x, i) => {
        if (x.lanes.length > 0 || x.f.lane || !overRefused(w, x.p)) return;
        n.clause3++;
        if (x.f.region !== "refused" || x.f.pending || x.f.guides.length > 0) bad.push(`${w.name} frame ${i}: ${x.f.region}, pending ${x.f.pending ?? "none"}, ${x.f.guides.length} guides`);
      });
    expect(bad.slice(0, 8), "refused place, clause 3").toEqual([]);
  });

  it("refused place, clause 4: a fly-through, and the frames after the view moved, are as before", () => {
    const bad: string[] = [];
    for (const w of walks) {
      const c = compared(w);
      if (w.kind === "fly") {
        n.clause4 += w.frames.length;
        if (digest(c.all) !== before[w.name]!.all) bad.push(`${w.name}: frames differ`);
      }
      if (w.kind === "hide") {
        n.clause4 += w.frames.filter((x) => x.afterHide).length;
        if (digest(c.afterHide) !== before[w.name]!.afterHide) bad.push(`${w.name}: the frames after the view moved differ`);
      }
    }
    expect(bad, "refused place, clause 4").toEqual([]);
  });

  it("refused place, clause 5: with an open gutter every walk is as before, and so is every walk from inside the column", () => {
    const bad: string[] = [];
    for (const w of walks) {
      // From inside the column (entered by the still gate, then slow back to the rail) no lane is entered by the rule.
      if (w.scene.host !== "open-gutter" && w.kind !== "from-inside") continue;
      n.clause5 += w.frames.length;
      if (digest(compared(w).all) !== before[w.name]!.all) bad.push(`${w.name}: frames differ`);
    }
    expect(bad, "refused place, clause 5").toEqual([]);
  });

  it("refused place, two lanes: every frame with two or more lanes under the pointer is as before", () => {
    const bad: string[] = [];
    for (const w of walks) {
      const c = compared(w);
      n.twoLane += c.twoLaneCount;
      if (c.twoLaneCount !== before[w.name]!.twoLaneCount || digest(c.twoLane) !== before[w.name]!.twoLane) bad.push(`${w.name}: two-lane frames differ`);
    }
    expect(bad, "refused place, two lanes").toEqual([]);
  });

  it("is not vacuous", () => {
    // eslint-disable-next-line no-console -- the sweep's counts, printed for whoever reads the test log
    console.log(`refused entry: ${JSON.stringify(n)}`);
    expect(n.clause1).toBeGreaterThan(0);
    expect(n.clause2Walks).toBeGreaterThan(0);
    expect(n.clause3).toBeGreaterThan(0);
    expect(n.twoLane).toBeGreaterThan(0);
  });
});
