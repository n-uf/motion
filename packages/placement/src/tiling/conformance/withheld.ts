/** Zones the adapter withholds (`withheld-refused`), and the map that never moves (`fixed-map`). */
import type { Point, Rect } from "../../geometry";
import type { TilingHeld } from "../drag";
import type { TilingHold } from "../hit";
import { inside, show } from "./oracle";
import { holdName, type HitRun } from "./run";

export function checkWithheld<T, K>(run: HitRun<T, K>): void {
  const { drag, hit, basis, options, check, samples, frame, FAR, oracle } = run;
  const { ops } = options;
  const { edge } = run.measures;
  const { laid, home, panes, stackOf, inSubject, live, givesLift, regionBox, expectAt } = oracle;
  // ---- withheld-refused: for every zone whose `drag.after(held).refusal?.code === "withheld"`, at uncovered sample
  // points with `{ shown: null }`: `placeAt` and `hold(null, p)` are null, `read` reports `{ held: null, refused:
  // held, mark: null }`, `drawn` is `base` on `"base"` / `lift` on `"lift"`, `release` commits the lift tree, and a
  // hold on home does not stick over withheld zones far from home.
  const nearRect = (r: Rect, p: Point, pad: number): boolean => p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
  const homeSources: Rect[] = [];
  if (home) homeSources.push(home);
  for (const pn of panes) {
    if (pn.band) homeSources.push(pn.band);
    const members = stackOf(laid.tree, pn.pane)?.members ?? [pn.pane];
    const hasLiveLiftPlace =
      (live({ kind: "swap", at: pn.at }) && givesLift({ kind: "swap", at: pn.at })) ||
      pn.sides.some((side) => live({ kind: "beside", at: pn.at, side }) && givesLift({ kind: "beside", at: pn.at, side })) ||
      (ops.parts?.(laid.tree, pn.pane, pn.rect) ?? []).some((part) => {
        if (live({ kind: "join", at: pn.at }) && givesLift({ kind: "join", at: pn.at })) return true;
        return (part.slots ?? []).some((_, i) => {
          const index = i < members.length ? members.slice(0, i).filter((m) => !inSubject(m)).length : undefined;
          const h: TilingHeld<K> = index === undefined ? { kind: "join", at: pn.at } : { kind: "join", at: pn.at, index };
          return live(h) && givesLift(h);
        });
      });
    if (hasLiveLiftPlace) homeSources.push(pn.rect);
  }
  const nearHomeSource = (p: Point): boolean =>
    drag.lift.folds.some((f, i) => f.railOf === i && inside(f.rail, p)) || homeSources.some((r) => nearRect(r, p, edge + 1));
  const withheldProbes: Point[] = [...samples];
  for (const pn of panes) {
    const r = pn.rect;
    if (drag.after({ kind: "swap", at: pn.at }).refusal?.code === "withheld") {
      const box = regionBox(r, "center", pn.sides);
      withheldProbes.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      if (pn.band && pn.facing) {
        const b = pn.band;
        if (pn.facing === "top") withheldProbes.push({ x: box.x + box.width / 2, y: (b.y + b.height + box.y + box.height) / 2 });
        else if (pn.facing === "bottom") withheldProbes.push({ x: box.x + box.width / 2, y: (box.y + b.y) / 2 });
        else if (pn.facing === "left") withheldProbes.push({ x: (b.x + b.width + box.x + box.width) / 2, y: box.y + box.height / 2 });
        else withheldProbes.push({ x: (box.x + b.x) / 2, y: box.y + box.height / 2 });
      }
    }
    for (const side of pn.sides) {
      if (drag.after({ kind: "beside", at: pn.at, side }).refusal?.code !== "withheld") continue;
      const box = regionBox(r, side, pn.sides);
      withheldProbes.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      if (r.width >= 4 && r.height >= 4) {
        withheldProbes.push(
          side === "top"
            ? { x: r.x + r.width / 2, y: r.y + 1 }
            : side === "bottom"
              ? { x: r.x + r.width / 2, y: r.y + r.height - 1 }
              : side === "left"
                ? { x: r.x + 1, y: r.y + r.height / 2 }
                : { x: r.x + r.width - 1, y: r.y + r.height / 2 },
        );
      }
    }
    for (const part of ops.parts?.(laid.tree, pn.pane, r) ?? []) {
      withheldProbes.push({ x: part.rect.x + part.rect.width / 2, y: part.rect.y + part.rect.height / 2 });
      for (const s of part.slots ?? []) withheldProbes.push({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
    }
  }
  const wantDrawn = basis === "base" ? drag.base : drag.lift;
  for (const p of withheldProbes) {
    const e = expectAt(p);
    if (e.tie || e.raw !== null || !e.refused || drag.after(e.refused).refusal?.code !== "withheld") continue;
    frame(FAR);
    const read = hit.read({ shown: null }, p);
    const place = hit.placeAt(p);
    const held0 = hit.hold(null, p);
    const drawn = hit.drawn(read);
    const released = hit.release(read);
    check(
      "withheld-refused",
      place === null &&
        held0 === null &&
        read.held === null &&
        show(read.refused) === show(e.refused) &&
        read.mark === null &&
        drawn === wantDrawn &&
        released.tree === drag.lift.tree,
      () =>
        `over withheld ${show(e.refused)} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: placeAt=${String(place)}, hold=${holdName(held0)}, held=${show(read.held)}, refused=${show(read.refused)}, mark=${read.mark ? read.mark.kind : "null"}, drawn=${drawn === wantDrawn ? "ok" : "wrong"}, release=${released.tree === drag.lift.tree ? "lift" : "other"}`,
    );
    if (home !== null && !nearHomeSource(p)) {
      const fromHome: TilingHold = { place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } };
      const heldFromHome = hit.hold(fromHome, p);
      check("withheld-refused", heldFromHome === null, () => `over withheld ${show(e.refused)} at ${p.x.toFixed(1)},${p.y.toFixed(1)} (far from home): hold(home, p) kept ${holdName(heldFromHome)}`);
    }
  }
}

/** Last in a run: nothing the checks before it held moved the map. */
export function checkFixedMap<T, K>(run: HitRun<T, K>): void {
  const { hit, check, samples, frame, fresh, targetsAtLift, snapshot, zonesBefore } = run;
  // ---- fixed-map: the targets are the lift's, and the zone map never moved.
  check("fixed-map", hit.targets === targetsAtLift && Object.isFrozen(hit.targets) && JSON.stringify(hit.targets) === snapshot, () => "the targets changed during the drag");
  const zonesAfter = samples.map((p) => hit.placeAt(p));
  const moved = zonesAfter.findIndex((z, i) => z !== zonesBefore[i]);
  check("fixed-map", moved < 0, () => `the zone at ${samples[moved]!.x.toFixed(1)},${samples[moved]!.y.toFixed(1)} changed from ${zonesBefore[moved]} to ${zonesAfter[moved]}`);
  // Holding every other place, then nothing, then a point: the place there is what nothing held gives.
  const places = new Map<string, Point>();
  samples.forEach((p, i) => {
    const z = zonesBefore[i] as (typeof zonesBefore)[number];
    if (z !== null && !places.has(z)) places.set(z, p);
  });
  const probes = samples.slice(0, 12);
  for (const [, at] of [...places].slice(0, 10)) {
    for (const q of probes) {
      frame(at);
      const r = fresh(q);
      const z = hit.placeAt(q);
      check("fixed-map", show(r.held) === show(z === null ? null : hit.heldOf(z)), () => `after holding the place at ${at.x.toFixed(1)},${at.y.toFixed(1)}, the point ${q.x.toFixed(1)},${q.y.toFixed(1)} reads ${show(r.held)}, nothing held gives ${z}`);
    }
  }
}
