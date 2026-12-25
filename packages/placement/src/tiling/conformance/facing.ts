/** The facing band of a run neighbor reads home (`neighbor-facing-band`). */
import type { Point } from "../../geometry";
import type { TilingHeld } from "../drag";
import type { TilingHold } from "../hit";
import { inside, show } from "./oracle";
import type { HitRun } from "./run";

/** A short run neighbor for `facingBands.short`: at most this many px along the run, little more than a title bar. */
const SHORT_NEIGHBOR = 64;

export function checkFacingBands<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, options, check, fresh, placeAt, facingBands, oracle } = run;
  const { ops } = options;
  const { laid, home, panes, HOME, stackOf, railOf, live, givesLift, centerOf } = oracle;
  // ---- neighbor-facing-band: on a run neighbor whose facing side gives the lift back, the band at that end of its swap
  // rectangle is home (one place with the lift rect: a hold at home stays that very hold, and a release changes
  // nothing), the rest of the rectangle is the swap, and home reaches no deeper than a quarter along the run.
  for (const pn of panes) {
    if (!pn.facing || !home) continue;
    const r = pn.rect;
    const alongY = pn.facing === "top" || pn.facing === "bottom";
    const along = alongY ? r.height : r.width;
    const partRects = (ops.parts?.(laid.tree, pn.pane, r) ?? []).map((q) => q.rect);
    const free = (p: Point): boolean => !partRects.some((q) => inside(q, p)) && railOf(p) === null;
    const name = `${String(pn.at)}'s ${pn.facing} band`;
    // Distance from the facing edge along the run, and the point at that depth and a share across the swap.
    const c = centerOf(r, pn.sides);
    const pointAt = (depth: number, across: number): Point => {
      const x = c.l + (c.r - c.l) * across;
      const y = c.t + (c.b - c.t) * across;
      if (pn.facing === "top") return { x, y: r.y + depth };
      if (pn.facing === "bottom") return { x, y: r.y + r.height - depth };
      if (pn.facing === "left") return { x: r.x + depth, y };
      return { x: r.x + r.width - depth, y };
    };
    const fromHome: TilingHold = { place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } };
    let banded = 0;
    const depth = pn.band ? (alongY ? pn.band.height : pn.band.width) : 0;
    for (const f of [0.1, 0.5, 0.9]) {
      for (const a of [0.1, 0.5, 0.9]) {
        const p = pointAt(depth * f, a);
        if (!pn.band || !free(p)) continue;
        banded++;
        const kept = hit.hold(fromHome, p);
        const r0 = fresh(p);
        check(
          "neighbor-facing-band",
          hit.placeAt(p) === "home" && JSON.stringify(kept) === JSON.stringify(fromHome) && r0.held?.kind === "home" && hit.release(r0).tree === drag.lift.tree,
          () => `${name} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: reads ${hit.placeAt(p)}, a hold at home goes to ${JSON.stringify(kept)}, a release commits ${show(hit.release(r0).held)}`,
        );
      }
    }
    // The rest of the swap rectangle: just past the band, at its middle and at its far end.
    const swap: TilingHeld<K> = { kind: "swap", at: pn.at };
    const want = show(live(swap) ? (givesLift(swap) ? HOME : swap) : null);
    const farEnd = alongY ? c.b - c.t : c.r - c.l;
    for (const d of [depth + 1, along / 2, farEnd - 1]) {
      for (const a of [0.1, 0.5, 0.9]) {
        const p = pointAt(d, a);
        if (!free(p) || inside(home, p) || (pn.band && inside(pn.band, p))) continue;
        check("neighbor-facing-band", show(placeAt(p)) === want, () => `${String(pn.at)}'s swap rectangle at ${p.x.toFixed(1)},${p.y.toFixed(1)} (${d.toFixed(1)} px from its ${pn.facing} edge) reads ${show(placeAt(p))}, not ${want}`);
      }
    }
    // Home reaches no deeper than a quarter along the run: probed every half pixel down the swap's middle line.
    let deepest = 0;
    for (let d = 0.25; d < along; d += 0.5) {
      const p = pointAt(d, 0.5);
      if (free(p) && !inside(home, p) && hit.placeAt(p) === "home") deepest = d;
    }
    check("neighbor-facing-band", deepest <= along * 0.25 + 0.5, () => `${name}: home reaches ${deepest.toFixed(1)} px into ${String(pn.at)}, more than a quarter of its ${along.toFixed(1)} px along the run`);
    if (banded > 0) {
      facingBands[alongY ? "y" : "x"]++;
      facingBands[pn.facing === "bottom" || pn.facing === "right" ? "before" : "after"]++;
      if (along <= SHORT_NEIGHBOR) facingBands.short++;
      if (stackOf(laid.tree, pn.pane)) facingBands.group++;
    }
  }
}
