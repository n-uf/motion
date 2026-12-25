/** A folding tree's rails under the pointer (`spine-no-place`) and a pane only the base folds (`named-case-refused`). */
import type { Point } from "../../geometry";
import type { TilingHeld } from "../drag";
import type { TilingHold } from "../hit";
import { paintedSpines } from "../painted";
import { inside, show } from "./oracle";
import { holdName, sameHold, type HitRun } from "./run";

export function checkSpines<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, options, check, samples, frame, randomPoint, FAR, oracle } = run;
  const { home, HOME } = oracle;
  // ---- spine-no-place: a painted strip is read as painted and moves nothing, in every frame. For each hold S (nothing,
  // home, and places held at sample points) and the frame F drawn for it (`frameFor`), every point of F's rail boxes,
  // corners and edges included: the read names F's rail and the pane `paintedSpines(F, railOffset)` paints there (null
  // in a gap); the hold after it draws F again (the lift basis holds nothing, its frame is the lift whatever is held;
  // the base basis keeps S), and a second step at the point changes nothing; a release gives what F shows (the lift
  // tree from nothing or home, `after(S)` from a place); nothing is refused there; with nothing held there is no place.
  const frameFor = (s: TilingHold | null) =>
    basis === "lift" ? drag.lift : s === null ? drag.base : s.place === "home" ? drag.lift : drag.after(hit.heldOf(s.place)!);
  const holdStates: (TilingHold | null)[] = [null];
  if (home) holdStates.push({ place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } });
  const heldPlaces = new Set<string>();
  for (const q of samples) {
    if (heldPlaces.size >= 6) break;
    const s = hit.hold(null, q);
    if (s && s.place !== "home" && !heldPlaces.has(s.place)) {
      heldPlaces.add(s.place);
      holdStates.push(s);
    }
  }
  for (const s of holdStates) {
    const F = frameFor(s);
    const railsOfF = F.folds.map((f, i) => ({ f, i })).filter(({ f, i }) => f.railOf === i);
    if (railsOfF.length === 0) continue;
    const painted = paintedSpines(F, options.railOffset);
    // The stateful hit, brought to S: nothing held, then S's own point.
    const enter = (): boolean => {
      frame(FAR);
      if (s === null) return true;
      const r = frame(s.from);
      return s.place === "home" ? r.held?.kind === "home" : r.held !== null && show(r.held) === show(hit.heldOf(s.place));
    };
    const keeps = basis === "lift" ? null : s;
    const wantHeld = keeps === null ? null : keeps.place === "home" ? HOME : hit.heldOf(keeps.place);
    for (const { f, i } of railsOfF) {
      const r = f.rail;
      const points: Point[] = [
        { x: r.x, y: r.y },
        { x: r.x + r.width, y: r.y + r.height },
        { x: r.x + r.width / 2, y: r.y },
        { x: r.x, y: r.y + r.height / 2 },
      ];
      for (let k = 0; k < 16; k++) points.push(randomPoint(r));
      for (const p of points) {
        const want = [...painted].find(([pane, q]) => F.folds.some((g) => g.railOf === i && g.panes.includes(pane)) && inside(q, p))?.[0] ?? null;
        const step = hit.hold(s, p);
        const again = hit.hold(step, p);
        const where = `rail ${i} of the frame for ${s ? s.place : "nothing"} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        check(
          "spine-no-place",
          sameHold(step, keeps) && sameHold(again, keeps) && (s !== null || hit.placeAt(p) === null),
          () => `${where}: the hold went to ${holdName(step)}, then ${holdName(again)}; it stays ${holdName(keeps)} (place with nothing held: ${hit.placeAt(p)})`,
        );
        if (!enter()) continue;
        const read = frame(p);
        const second = frame(p);
        check(
          "spine-no-place",
          show(read.held) === show(wantHeld) && read.refused === null && hit.drawn(read) === F && JSON.stringify(second) === JSON.stringify(read),
          () => `${where}: held ${show(read.held)} (stays ${show(wantHeld)}), refused ${show(read.refused)}, the frame ${hit.drawn(read) === F ? "stays" : "moved"}`,
        );
        const rel = hit.release(read);
        check(
          "spine-no-place",
          wantHeld === null || wantHeld.kind === "home" ? rel.tree === drag.lift.tree : rel === drag.after(wantHeld),
          () => `${where}: a release commits ${show(rel.held)}, the frame shows ${show(wantHeld)}`,
        );
        const at = s === null ? hit.foldedAt(p) : read.folded;
        check(
          "spine-no-place",
          read.folded?.rail === i && read.folded.pane === want && at?.rail === i && at.pane === want,
          () => `${where}: reads ${JSON.stringify(read.folded)}, foldedAt ${JSON.stringify(at)}, painted ${String(want)}`,
        );
      }
    }
  }
}

export function checkNamedCase<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, check, fresh, oracle } = run;
  const { subjectKey, baseFolded, stackOf, atOf } = oracle;
  // ---- named-case-refused: on the lift, a pane the lift draws open and the base folds is a target, every place on
  // it refused `folded`; over it nothing is held and the refused place is named.
  if (basis === "lift") {
    for (const [pane, r] of drag.lift.layout) {
      // The pane, or what the base draws in its slot (a torn stack's remnant): folded there, it is the named case.
      const at = atOf(pane);
      if (at === null || !baseFolded.has(at)) continue;
      const target = hit.targets.find((t) => !t.part && !t.home && t.pane === pane);
      // A swap with the stack a tab is torn from is the subject's own place (`self`), folded or not.
      const torn = !!stackOf(drag.lift.tree, at) && stackOf(drag.lift.tree, at)?.id === stackOf(drag.lift.tree, subjectKey)?.id;
      const places: TilingHeld<K>[] = [...(torn ? [] : [{ kind: "swap", at } as const]), ...(["top", "right", "bottom", "left"] as const).map((side): TilingHeld<K> => ({ kind: "beside", at, side }))];
      const codes = places.map((h) => drag.after(h).refusal?.code);
      const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      const read = fresh(c);
      check(
        "named-case-refused",
        target?.at === at && codes.every((code) => code === "folded") && hit.placeAt(c) === null && read.held === null && read.refused !== null,
        () => `${String(pane)}, open at the lift and folded in the base as ${String(at)}: target ${target ? String(target.at) : "none"}, refusals ${codes.join(",")}, place ${hit.placeAt(c)}, refused ${show(read.refused)}`,
      );
    }
  }
}
