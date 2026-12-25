/** The hold rule on paths: walks and sweeps (`stillness`, `one-pass`, `shown-equals-landed`), and its two measures (`hold-measures`). */
import type { Point } from "../../geometry";
import type { TilingHitRead, TilingHold } from "../hit";
import { inside, show } from "./oracle";
import { holdName, sameHold, type HitRun } from "./run";

/** Random walks and straight sweeps, through the intent-like driver. */
export function checkWalks<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, options, check, rnd, frame, randomPoint, FAR, oracle } = run;
  const { area } = options;
  const { HOME } = oracle;
  // ---- Gestures: random walks and straight sweeps, through the intent-like driver.
  const checkFrame = (p: Point, r: TilingHitRead<K>): void => {
    const ok = r.held === null || r.held.kind === "home" || drag.after(r.held).refusal === null;
    const rel = hit.release(r);
    const drawn = hit.drawn(r);
    const wantDrawn = basis === "lift" ? drag.lift : r.held === null ? drag.base : r.held.kind === "home" ? drag.lift : drag.after(r.held);
    check(
      "shown-equals-landed",
      ok && rel === drag.after(r.held ?? HOME) && drawn === wantDrawn && (r.held !== null || rel.tree === drag.lift.tree),
      () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: held ${show(r.held)}${ok ? "" : " (refused)"}, release ${show(rel.held)}`,
    );
  };
  for (let w = 0; w < 4; w++) {
    frame(FAR);
    let p = randomPoint(area);
    // The pure hold along the same walk (the stateful one memoizes the last point, so it cannot show stillness).
    let state: TilingHold | null = null;
    for (let i = 0; i < 40; i++) {
      p = { x: Math.min(area.x + area.width, Math.max(area.x, p.x + (rnd() - 0.5) * 60)), y: Math.min(area.y + area.height, Math.max(area.y, p.y + (rnd() - 0.5) * 60)) };
      checkFrame(p, frame(p));
      state = hit.hold(state, p);
      // Stillness: the same point again changes nothing, from the walk's state and from nothing held.
      const still = hit.hold(state, p);
      check("stillness", sameHold(still, state), () => `a still pointer at ${p.x.toFixed(1)},${p.y.toFixed(1)} changed ${holdName(state)} to ${holdName(still)}`);
      const fresh0 = hit.hold(null, p);
      const twice = hit.hold(fresh0, p);
      check("stillness", sameHold(twice, fresh0), () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)} hold(hold(null, p), p) is ${holdName(twice)}, hold(null, p) ${holdName(fresh0)}`);
      // Away (far outside the stage, where nothing is held) and back: as if nothing had been held.
      const back = hit.hold(hit.hold(state, FAR), p);
      check("stillness", sameHold(back, fresh0), () => `away and back to ${p.x.toFixed(1)},${p.y.toFixed(1)} reads ${holdName(back)}, nothing held gives ${holdName(fresh0)}`);
    }
  }
  // One pass: a straight sweep meets each place at most once (the pure hold, so the stateful one is left alone). Home
  // shows nothing and may come back: its rect, then a title bar's join, then the pane's band that gives the lift back
  // is the ruling's own sequence for a drag onto the pane below.
  for (let s = 0; s < 6; s++) {
    const a = randomPoint(area);
    const b = randomPoint(area);
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.5));
    let state: TilingHold | null = null;
    const met: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
      state = hit.hold(state, p);
      if (state && met[met.length - 1] !== state.place) met.push(state.place);
    }
    const twice = met.filter((m, i) => m !== "home" && met.indexOf(m) !== i);
    check("one-pass", twice.length === 0, () => `a sweep from ${a.x.toFixed(0)},${a.y.toFixed(0)} to ${b.x.toFixed(0)},${b.y.toFixed(0)} met ${met.join(" > ")}`);
  }
}

/** What keeps a held place, and what does not: the edge measure and the travel measure. */
export function checkMeasures<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, options, check, rnd, samples, randomPoint, oracle } = run;
  const { edge, travel, cap } = run.measures;
  const { area } = options;
  const { home, railOf, givesLift, expectAt, expectedPlace } = oracle;
  // Wobble: within the edge measure of the held zone, or inside its pane within the travel measure, the place stays.
  for (let k = 0; k < 12; k++) {
    const a = samples[Math.floor(rnd() * samples.length)]!;
    const e = expectAt(a);
    if (e.tie || !e.raw || e.raw.kind === "home" || givesLift(e.raw) || !e.box || !e.pane) continue;
    const start = hit.hold(null, a);
    if (!start) continue;
    const box = e.box;
    const ex = Math.min(edge, cap * box.width);
    const ey = Math.min(edge, cap * box.height);
    const zoneOf = (p: Point): string => show(expectedPlace(expectAt(p)));
    const want = show(e.raw);
    const path: Point[] = [];
    for (let i = 0; i < 20 && path.length < 10; i++) {
      // A point of the same zone near the start, moved within the edge measure.
      const z = { x: a.x + (rnd() - 0.5) * box.width * 0.5, y: a.y + (rnd() - 0.5) * box.height * 0.5 };
      if (zoneOf(z) !== want || !inside(e.box, z)) continue;
      const ang = rnd() * Math.PI * 2;
      const len = Math.sqrt(rnd()) * 0.9;
      const p = { x: z.x + Math.cos(ang) * ex * len, y: z.y + Math.sin(ang) * ey * len };
      // A rail holds nothing (spine-no-place): not a point of a place's measure.
      if (railOf(p) === null) path.push(p);
    }
    // And points inside the pane (not over home) within the travel measure of the start.
    const tb = hit.heldOf(start.place)?.kind === "join" ? null : box;
    if (tb) {
      const rx = Math.min(travel, cap * tb.width);
      const ry = Math.min(travel, cap * tb.height);
      for (let i = 0; i < 10; i++) {
        const ang = rnd() * Math.PI * 2;
        const len = Math.sqrt(rnd()) * 0.9;
        const p = { x: a.x + Math.cos(ang) * rx * len, y: a.y + Math.sin(ang) * ry * len };
        if (inside(e.pane.rect, p) && !(home && inside(home, p)) && railOf(p) === null) path.push(p);
      }
    }
    let state: TilingHold | null = start;
    for (const p of path) {
      state = hit.hold(state, p);
      check("hold-measures", state?.place === start.place, () => `${want} taken at ${a.x.toFixed(1)},${a.y.toFixed(1)} went to ${state ? show(hit.heldOf(state.place)) : "nothing"} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      if (state?.place !== start.place) break;
    }
  }
  // The upper bound: a place taken at one point and kept at another is within the edge measure of where its zone shows
  // on the map (probed every half pixel), or within the travel measure (at most `travel` px per axis) of where it was
  // taken. Past both the point reads the map. Probed at random pairs and, with a home, in home's rim, where a zone may
  // run on beneath home: home wins there, so a place is measured from its visible part alone.
  const shows = (p: Point, place: string): boolean => {
    for (let dx = -edge; dx <= edge; dx += 0.5) for (let dy = -edge; dy <= edge; dy += 0.5) if (hit.placeAt({ x: p.x + dx, y: p.y + dy }) === place) return true;
    return false;
  };
  const rim: Point[] = [];
  if (home && home.width > 2 * edge && home.height > 2 * edge) {
    const d = Math.min(edge / 2, 2);
    for (const f of [0.15, 0.5, 0.85]) {
      rim.push({ x: home.x + home.width * f, y: home.y + d }, { x: home.x + home.width * f, y: home.y + home.height - d });
      rim.push({ x: home.x + d, y: home.y + home.height * f }, { x: home.x + home.width - d, y: home.y + home.height * f });
    }
  }
  let probed = 0;
  const pairs: [Point, Point][] = [];
  for (const p of rim) for (let i = 0; i < 4; i++) pairs.push([randomPoint(area), p]);
  for (let i = 0; i < 40; i++) pairs.push([randomPoint(area), randomPoint(area)]);
  for (const [q, p] of pairs) {
    const taken = hit.hold(null, q);
    if (!taken || taken.place === "home") continue;
    const kept = hit.hold(taken, p);
    if (kept?.place !== taken.place || hit.placeAt(p) === taken.place) continue;
    // Over a strip of the frame drawn for the place, the place stays by the strip rule (spine-no-place), not a measure.
    const shownFrame = basis === "lift" ? drag.lift : drag.after(hit.heldOf(taken.place)!);
    if (shownFrame.folds.some((f, i) => f.railOf === i && inside(f.rail, p))) continue;
    // A pane you see folded takes no drop: where the map's place names a pane drawn as a strip at the lift and in that
    // frame, the place stays by that rule, not a measure.
    const mapHeld = hit.placeAt(p) === null ? null : hit.heldOf(hit.placeAt(p)!);
    const takenHeld = hit.heldOf(taken.place);
    if (basis === "base" && mapHeld && mapHeld.kind !== "home" && drag.lift.spines.has(mapHeld.at) && shownFrame.spines.has(mapHeld.at) && !(takenHeld && takenHeld.kind !== "home" && takenHeld.at === mapHeld.at)) continue;
    // Over home the travel measure never keeps a place.
    if (!(home && inside(home, p)) && Math.abs(p.x - taken.from.x) < travel && Math.abs(p.y - taken.from.y) < travel) continue;
    if (probed++ >= 24) break;
    check("hold-measures", shows(p, taken.place), () => `${taken.place} taken at ${q.x.toFixed(1)},${q.y.toFixed(1)} is kept at ${p.x.toFixed(1)},${p.y.toFixed(1)}, past both measures (the map reads ${hit.placeAt(p)})`);
  }
}
