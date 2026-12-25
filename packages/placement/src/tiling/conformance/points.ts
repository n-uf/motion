/** The hit's checks point by point from nothing held (`zone-rule`, `existence`, `lift-equals-home`, `shown-under-pointer`), a pane's sides and its zones' shape. */
import type { Point, Rect } from "../../geometry";
import type { Side } from "../../side";
import type { TilingHeld } from "../drag";
import { inside, show } from "./oracle";
import type { HitRun } from "./run";

const within = (a: Rect, b: Rect, e = 1e-6): boolean => a.x >= b.x - e && a.y >= b.y - e && a.x + a.width <= b.x + b.width + e && a.y + a.height <= b.y + b.height + e;
const sameRect = (a: Rect | undefined, b: Rect | undefined, e = 1e-3): boolean =>
  !!a && !!b && Math.abs(a.x - b.x) <= e && Math.abs(a.y - b.y) <= e && Math.abs(a.width - b.width) <= e && Math.abs(a.height - b.height) <= e;

/** Each sample point against the copy of the rule, from nothing held. */
export function checkPoints<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, options, check, samples, fresh, placeAt, reported, oracle } = run;
  const { home, subjectKey, hasMaster, drawnAs, givesLift, expectAt, expectedPlace } = oracle;
  // ---- zone-rule, existence, lift-equals-home, shown-under-pointer: point by point, from nothing held.
  for (const p of samples) {
    const e = expectAt(p);
    if (e.tie) continue;
    const want = expectedPlace(e);
    const got = placeAt(p);
    check("zone-rule", show(got) === show(want), () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${show(got)}, the rule says ${show(want)}`);
    if (got && got.kind !== "home") check("existence", drag.after(got).refusal === null, () => `${show(got)} is offered but refused (${drag.after(got).refusal?.code})`);
    const r = fresh(p);
    if (e.raw === null && e.refused) check("existence", r.held === null && show(r.refused) === show(e.refused), () => `over refused ${show(e.refused)}: held ${show(r.held)}, refused ${show(r.refused)}`);
    if (e.raw && e.raw.kind !== "home" && givesLift(e.raw)) {
      check("lift-equals-home", r.held?.kind === "home" && hit.release(r).tree === drag.lift.tree, () => `${show(e.raw)} gives the lift back but reads ${show(r.held)}`);
    }
    if (basis === "lift" && r.mark && e.pane) {
      const m = r.mark;
      check("shown-under-pointer", inside(m.rect, p) && within(m.rect, e.pane.rect) && (m.kind !== "swap" || sameRect(m.wash ?? undefined, home ?? undefined) || (m.wash === null && home === null)), () => `${show(r.held)}: mark ${JSON.stringify(m.rect)} at ${p.x.toFixed(1)},${p.y.toFixed(1)}, pane ${JSON.stringify(e.pane!.rect)}`);
    }
    if (basis === "base" && r.held && r.held.kind !== "home") {
      const a = drag.after(r.held);
      if (r.held.kind === "swap") {
        if (!a.landing || !inside(a.landing, p)) reported.swapsBeside++;
      } else {
        const at = drawnAs(a.tree, r.held.at);
        const own = drawnAs(a.tree, subjectKey);
        const others = [...a.layout].some(([k, rect]) => k !== at && k !== own && drag.base.layout.has(k) && !sameRect(rect, drag.base.layout.get(k)));
        const under = !!a.landing && inside(a.landing, p);
        // A fixed length keeps the subject's size wherever it lands, and a master split lays its stack out anew: the
        // landing need not reach the pointer (counted).
        // Under a fold the layout may fold again around the landing, and a new split's fold floors move the landing's
        // edge without opening or folding anything (counted, not failed).
        if (others || options.fixed || options.fixedAcross || hasMaster || options.fold) {
          reported.insertsMoveOthers++;
          if (!under) reported.insertsMoveOthersBeside++;
        } else check("shown-under-pointer", under, () => `${show(r.held)}: landing ${JSON.stringify(a.landing)} does not contain ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      }
    }
  }
}

/** Each pane's sides, on the points of its edges. */
export function checkSides<T, K>(run: HitRun<T, K>): void {
  const { options, check, placeAt, oracle } = run;
  const { ops } = options;
  const { laid, home, panes, changed, live, givesLift, givesLiftTree, regionOf } = oracle;
  // ---- new-arrangement-sides: at a point 1 px in from the middle of each of a pane's edges (off parts and home), a
  // side insert shows exactly when its insert gives a new arrangement (the copy's `sidesOf`); where it does not, no
  // insert of that side is offered there.
  for (const pn of panes) {
    const r = pn.rect;
    if (r.width < 4 || r.height < 4) continue;
    const partRects = (ops.parts?.(laid.tree, pn.pane, r) ?? []).map((q) => q.rect);
    const free = (p: Point): boolean => !(home && inside(home, p)) && !partRects.some((q) => inside(q, p));
    const probes: [Side, Point][] = [
      ["top", { x: r.x + r.width / 2, y: r.y + 1 }],
      ["bottom", { x: r.x + r.width / 2, y: r.y + r.height - 1 }],
      ["left", { x: r.x + 1, y: r.y + r.height / 2 }],
      ["right", { x: r.x + r.width - 1, y: r.y + r.height / 2 }],
    ];
    for (const [side, p] of probes) {
      if (!free(p)) continue;
      const got = placeAt(p);
      const want: TilingHeld<K> = { kind: "beside", at: pn.at, side };
      const isSide = got?.kind === "beside" && got.side === side;
      if (pn.sides.includes(side)) {
        // A pane narrower than the center's floor has no band there: the point is in its middle.
        // A side kept by the bounds clause whose insert gives the lift's arrangement reads as home.
        if (live(want) && regionOf(r, p, pn.sides) === side) check("new-arrangement-sides", isSide || (givesLift(want) && got?.kind === "home"), () => `${String(pn.at)} reads ${show(got)} at its ${side} edge, a new arrangement`);
      } else {
        const t = changed(want);
        check("new-arrangement-sides", !isSide, () => `${String(pn.at)} offers its ${side} insert, which gives the ${t !== null && givesLiftTree(t) ? "lift's" : "swap's"} arrangement`);
      }
    }
  }
}

/** Every zone of every pane is convex. */
export function checkConvex<T, K>(run: HitRun<T, K>): void {
  const { hit, options, check, randomPoint, oracle } = run;
  const { ops } = options;
  const { laid, home, panes } = oracle;
  // ---- zones-convex: two points in one zone of a pane (off parts and home) have their midpoint in it too.
  for (const pn of panes) {
    const partRects = (ops.parts?.(laid.tree, pn.pane, pn.rect) ?? []).map((q) => q.rect);
    const free = (p: Point): boolean => !(home && inside(home, p)) && !partRects.some((q) => inside(q, p));
    for (let k = 0; k < 24; k++) {
      const a = randomPoint(pn.rect);
      const b = randomPoint(pn.rect);
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (!free(a) || !free(b) || !free(m)) continue;
      const za = hit.placeAt(a);
      if (za === null || za === "home" || za !== hit.placeAt(b)) continue;
      check("zones-convex", hit.placeAt(m) === za, () => `${za} at ${a.x.toFixed(1)},${a.y.toFixed(1)} and ${b.x.toFixed(1)},${b.y.toFixed(1)}, ${hit.placeAt(m)} between`);
    }
  }
}
