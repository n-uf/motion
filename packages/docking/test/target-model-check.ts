/**
 * The target model's property check: over generated windows (edge kinds × empty or occupied × item kinds ×
 * sides × insets × side bars), every point inside an edge that takes the dragged kind maps to exactly one target or
 * refusal of that edge (no hole, no overlap), in the point's own zone; the item's own rect maps only to home; and every
 * docked target's slot is its landing. Two test files run it, each on its share of the seeds: `./target-model.test.ts`
 * and `./target-model-2.test.ts`.
 */
import { expect, it } from "vitest";
import { area, subtract } from "@n-uf/placement";
import { SPOT_PITCH, isSideBar, lanes, liftItem, parseTargetId, refusals, solve, stops, targets, zoneTakes, type DockEdge, type DockState, type DockLayout, type DockDrop, type Zone } from "../src";
import { lostSlots, opensEmpty, targetZones, zoneExtents } from "../src/targets";
import { targetAt } from "@n-uf/motion/drag";
import { modelState } from "./model-window";
import { fixedKeepClear } from "./fixture";

export type R = { x: number; y: number; width: number; height: number };
const ORIGIN_PT = { x: 0, y: 0 };
/** A panel column (cut by halves of its panels), not a bar, toolbar rail, or side toolbar bar (cut by landings). */
const byHalves = (s: DockState, e: DockEdge): boolean => (e.side === "left" || e.side === "right") && !e.compact && !isSideBar(s, e);
/** Two rects overlap along an edge's axis by more than half a pixel. */
const overlapsAlong = (a: R, b: R, vertical: boolean): boolean => (vertical ? a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5 : a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5);
/** Half-open, so two tiles that meet share no point. */
export const inside = (r: R, p: { x: number; y: number }): boolean => p.x >= r.x - 1e-9 && p.x < r.x + r.width - 1e-9 && p.y >= r.y - 1e-9 && p.y < r.y + r.height - 1e-9;
/** A target's zone: its pieces (`hits`) when it has them, else its `hit`. */
export const zoneOfT = (t: { hit: R; hits?: readonly R[] }): readonly R[] => t.hits ?? [t.hit];
const inTarget = (t: { hit: R; hits?: readonly R[] }, p: { x: number; y: number }): boolean => zoneOfT(t).some((r) => inside(r, p));
const same = (a: R, b: R): boolean => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.width - b.width) < 0.01 && Math.abs(a.height - b.height) < 0.01;

/** The categories a point can fail by. */
export type Failure = "hole" | "overlap" | "other-zone" | "own-not-home" | "slot-not-landing" | "duplicate-id" | "virtual-hole" | "virtual-overlap" | "refusal-order" | "lost-slot" | "refused-owns" | "seen-hole" | "seen-refused" | "beside-own-not-home" | "aim-order" | "strip-owned" | "refused-edge-drawn" | "min-hit";

/** The edge a target or refusal belongs to, and its zone (null: no zone). */
function edgeZoneOf(s: DockState, l: DockLayout, id: string, t: DockDrop): { edge: string | null; zone: Zone | null } {
  const p = t.place;
  if (p.kind === "gap") return { edge: p.edge, zone: p.zone };
  if (p.kind === "home") {
    // A home target's edge is the dragged item's own; its zone is the item's.
    const m = /^(?:gap|strip):([^:]+):(start|center|end)/.exec(t.id);
    if (m) return { edge: m[1]!, zone: m[2] as Zone };
    const it = l.items[id];
    return { edge: it?.edge ?? null, zone: s.items[id]?.align ?? "start" };
  }
  return { edge: null, zone: null };
}

/** Runs the check over `seeds`; returns the failure counts per category and a few examples. */
export function propertyCheck(seeds: readonly number[], flush = false, middle = false, railDrop = false): { points: number; aimPoints: number; stripPoints: number; counts: Record<Failure, number>; examples: string[] } {
  const counts: Record<Failure, number> = { hole: 0, overlap: 0, "other-zone": 0, "own-not-home": 0, "slot-not-landing": 0, "duplicate-id": 0, "virtual-hole": 0, "virtual-overlap": 0, "refusal-order": 0, "lost-slot": 0, "refused-owns": 0, "seen-hole": 0, "seen-refused": 0, "beside-own-not-home": 0, "aim-order": 0, "strip-owned": 0, "refused-edge-drawn": 0, "min-hit": 0 };
  const examples: string[] = [];
  const fail = (k: Failure, msg: string): void => {
    counts[k]++;
    if (examples.length < 40) examples.push(`${k}: ${msg}`);
  };
  let points = 0;
  // The points the aim-order category samples (counted in `points` too).
  let aimPoints = 0;
  // The points the strip-owned category samples (counted in `points` too).
  let stripPoints = 0;
  for (const seed of seeds) {
    const s = modelState(seed, flush, middle, railDrop);
    const now = solve(s);
    for (const id of Object.keys(s.items)) {
      const it = s.items[id]!;
      if (it.fixed || it.closed) continue;
      // `home:<id>` is an alias of home's tile, for hosts that read it (home's only tile when no slot is home).
      const all = targets(s, id).filter((t) => !t.free);
      const slotHome = all.some((t) => t.place.kind === "home" && !t.id.startsWith("home:"));
      const ts = all.filter((t) => !(slotHome && t.id.startsWith("home:")));
      const rs = refusals(s, id);
      // The zone `lanes()` docks the item in at a point of an edge (home: its own zone), asked only where needed.
      let laneRegions: ReturnType<typeof lanes> | null = null;
      const laneZoneAt = (edgeId: string, pt: { x: number; y: number }): Zone | null => {
        laneRegions ??= lanes(s, id);
        const ln = laneRegions.lanes.find((l) => l.id === edgeId);
        const a = ln?.axis === "x" ? pt.x : pt.y;
        const sp = ln?.spots.find((x) => a >= x.along[0] && a <= x.along[1]);
        if (!sp) return null;
        const l = sp.home && !sp.slide ? now : sp.target.after(pt).layout;
        return l.items[id]?.edge === edgeId ? (l.items[id].zone ?? "start") : null;
      };
      // A rail drop strip owns its rect: every point in it maps to one rail target, never to a refusal or another target.
      // The other categories sample only outside the strips.
      const strips = [...new Map(all.filter((t) => t.strip).map((t) => [JSON.stringify(t.strip), t.strip!])).values()];
      const inStrip = (pt: { x: number; y: number }): boolean => strips.some((r) => inside(r, pt));
      for (const r of strips)
        for (let x = r.x + 2; x < r.x + r.width - 1; x += 6)
          for (let y = r.y + 3; y < r.y + r.height - 1; y += 9) {
            const pt = { x, y };
            points++;
            stripPoints++;
            const hits = [...ts.filter((t) => inTarget(t, pt)).map((t) => t.id), ...rs.filter((x) => inTarget(x, pt)).map((x) => x.id)];
            if (hits.length !== 1 || !hits[0]!.startsWith("rail:")) fail("strip-owned", `seed ${seed} drag ${id} at ${x.toFixed(0)},${y.toFixed(0)}: ${hits.join(", ") || "nothing"}`);
          }
      // Every slot the filter keeps, with room in its zone, keeps a hit; on a bar or a toolbar rail, where the pointer
      // takes the nearest landing, a gap whose landing is never the nearest has none, and is a stop all the same: at
      // every point along its edge another place's landing is at least as near.
      const stopsNow = stops(s, id);
      for (const x of lostSlots(s, id)) {
        const p = parseTargetId(x);
        const edge = p?.kind === "gap" ? s.edges.find((e) => e.id === p.edge) : undefined;
        const lostStop = stopsNow.find((t) => t.id === x);
        const le = edge && now.edges[edge.id];
        if (edge && !byHalves(s, edge) && lostStop?.slot && le) {
          const v = edge.side === "left" || edge.side === "right";
          const span = (r: R): [number, number] => (v ? [r.y, r.y + r.height] : [r.x, r.x + r.width]);
          const dAt = (r: R, q: number): number => Math.max(0, span(r)[0] - q, q - span(r)[1]);
          const others = [...stopsNow.filter((t) => t.id !== x && t.place.kind === "gap" && t.place.edge === edge.id && t.slot).map((t) => t.slot!), ...(now.items[id]?.edge === edge.id ? [now.items[id].rect] : [])];
          const [e0, e1] = span(le.rect);
          let nearer: number | null = null;
          for (let q = e0 + 0.5; q < e1 && nearer === null; q += 3) if (dAt(lostStop.slot, q) + 0.5 < Math.min(...others.map((r) => dAt(r, q)))) nearer = q;
          if (nearer === null) continue;
          // (A free stretch over zones is one place in the edge's order: another zone's gap of that order holds it. Which
          // zone docks it there is the zone extents' question, not the aim order's.)
          const orderOf = (l: DockLayout): string =>
            Object.entries(l.items)
              .filter(([, it]) => it.edge === edge.id && !it.inMenu && !it.floating && it.rect.width >= 1 && it.rect.height >= 1)
              .sort(([, a], [, b]) => span(a.rect)[0] - span(b.rect)[0])
              .map(([k]) => k)
              .join(" ");
          const mineOrder = orderOf(lostStop.after(ORIGIN_PT).layout);
          if (all.some((t) => t.place.kind === "gap" && t.place.edge === edge.id && orderOf(t.after(ORIGIN_PT).layout) === mineOrder)) continue;
          if (mineOrder === orderOf(now) && all.some((t) => t.place.kind === "home")) continue;
          fail("lost-slot", `seed ${seed} drag ${id} ${x}: its landing is the nearest at ${nearer.toFixed(1)}, yet no pointer reaches it`);
          continue;
        }
        fail("lost-slot", `seed ${seed} drag ${id} ${x}`);
      }
      // A target is a place a pointer can be: a zone under 1 px each way, or 1 px² in all, is as good as lost.
      for (const t of all) {
        const pieces = zoneOfT(t);
        if (pieces.some((p) => p.width < 1 || p.height < 1) || pieces.reduce((n, p) => n + p.width * p.height, 0) < 1) fail("lost-slot", `seed ${seed} drag ${id} ${t.id}: a sub-pixel hit ${JSON.stringify(t.hit)}`);
      }
      // Every point is sampled in the seen geometry: the layout as it is now, the item in place.
      const seen = now;
      // Ids are unique per call: every target's, and every refusal's.
      for (const ids of [all.map((t) => t.id), rs.map((x) => x.id)]) {
        const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
        if (twice.length) fail("duplicate-id", `seed ${seed} ${id} ${twice.join(", ")}`);
      }
      // A zone's refusals are numbered by where they lie along the edge: `refuse:<edge>:<zone>`, then `:1`, `:2`, …
      for (const r of rs) {
        const n = r.id === `refuse:${r.edge}:${r.zone}` ? 0 : Number(r.id.slice(`refuse:${r.edge}:${r.zone}:`.length));
        const side = s.edges.find((e) => e.id === r.edge)?.side;
        const vertical = side ? side === "left" || side === "right" : r.edge.startsWith("rail:");
        const at = (x: typeof r): [number, number] => (vertical ? [x.hit.y, x.hit.x] : [x.hit.x, x.hit.y]);
        const earlier = (x: typeof r): boolean => at(x)[0] < at(r)[0] || (at(x)[0] === at(r)[0] && at(x)[1] < at(r)[1]);
        const before = rs.filter((x) => x.edge === r.edge && x.zone === r.zone && earlier(x)).length;
        if (n !== before) fail("refusal-order", `seed ${seed} ${id} ${r.id} is number ${before} along its edge`);
      }
      // A refused place owns nothing against other edges: a side's rail that refuses every drop of the item (it offers
      // no rail target) changes no other target. Without it (its rail not taking the kind) every other target is the same.
      for (const side of ["left", "right"] as const) {
        if (!s.rails?.[side]?.accepts.includes(it.kind) || !s.columns?.[side]?.accepts.includes(it.kind)) continue;
        if (!rs.some((r) => r.edge === `rail:${side}`) || all.some((t) => t.id.startsWith(`rail:${side}:`))) continue;
        const rails = { ...s.rails, [side]: { ...s.rails[side], accepts: s.rails[side].accepts.filter((k) => k !== it.kind) } };
        const key = (list: readonly DockDrop[]): string => JSON.stringify(list.map((t) => [t.id, t.hit]));
        if (key(all) !== key(targets({ ...s, rails }, id).filter((t) => !t.free))) fail("refused-owns", `seed ${seed} drag ${id}: the refused rail:${side} moves other targets`);
      }
      // A refusal owns nothing, whether its zone has targets or not: it never lies on another edge's drawn rect (as
      // seen, the item in place; an edge's lifted rect, which a preview may show, is not what owns space),
      // nor on any piece of a target's hit.
      const meets = (a: R, b: R): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-6;
      for (const r of rs) {
        for (const p of zoneOfT(r)) {
          for (const t of all) for (const h of t.hits ?? [t.hit]) if (meets(p, h)) fail("refused-owns", `seed ${seed} drag ${id}: ${r.id} lies on ${t.id}`);
          for (const [eid, e] of Object.entries(seen.edges)) {
            if (eid === r.edge || e.rect.width <= 1e-6 || e.rect.height <= 1e-6) continue;
            if (meets(p, e.rect)) fail("refused-owns", `seed ${seed} drag ${id}: ${r.id} lies on ${eid}`);
          }
        }
      }
      // A refusal matches what is drawn: an edge that takes the kind in no zone gives one refusal, `refuse:<edge>:start`,
      // whose pieces (`hits`, else `hit`) are its drawn rect in the stage less what the targets own, every piece at least
      // 1 px each way and `hit` the largest; every refusal lies in the stage, and a zone's refusal on a real edge never runs
      // past the edge's ends.
      for (const r of rs) {
        for (const p of zoneOfT(r)) {
          const out = p.x < s.stage.x - 1e-6 || p.y < s.stage.y - 1e-6 || p.x + p.width > s.stage.x + s.stage.width + 1e-6 || p.y + p.height > s.stage.y + s.stage.height + 1e-6;
          if (out) fail("refused-edge-drawn", `seed ${seed} drag ${id}: ${r.id} reaches past the stage`);
          const e = s.edges.find((x) => x.id === r.edge);
          const d = e && seen.edges[e.id]?.rect;
          if (!e || !d || d.width < 1e-6 || d.height < 1e-6) continue;
          const v = e.side === "left" || e.side === "right";
          const past = v ? p.y < d.y - 1e-6 || p.y + p.height > d.y + d.height + 1e-6 : p.x < d.x - 1e-6 || p.x + p.width > d.x + d.width + 1e-6;
          if (past) fail("refused-edge-drawn", `seed ${seed} drag ${id}: ${r.id} runs past ${e.id}'s ends`);
        }
      }
      for (const e of s.edges) {
        const d = seen.edges[e.id]?.rect;
        if (!d || d.width < 1e-6 || d.height < 1e-6 || (["start", "center", "end"] as const).some((z) => zoneTakes(e, z, it.kind))) continue;
        const x0 = Math.max(d.x, s.stage.x);
        const y0 = Math.max(d.y, s.stage.y);
        const shown = { x: x0, y: y0, width: Math.min(d.x + d.width, s.stage.x + s.stage.width) - x0, height: Math.min(d.y + d.height, s.stage.y + s.stage.height) - y0 };
        if (shown.width <= 1e-6 || shown.height <= 1e-6) continue;
        const want = all
          .flatMap((t) => t.hits ?? [t.hit])
          .reduce<R[]>((ps, cut) => ps.flatMap((p) => subtract(p, cut)), [shown])
          .filter((p) => p.width >= 1 && p.height >= 1);
        const mine = rs.filter((r) => r.edge === e.id);
        const r = mine[0];
        const pieces = r ? zoneOfT(r) : [];
        const largestOk = !r || pieces.every((p) => area(p) <= area(r.hit) + 1e-9);
        // The pieces cover what is left, piece by piece (cut up the same way or not): every `want` piece less the union
        // of the pieces leaves at most a 1 px rim. And they lie inside it, apart.
        const within = pieces.every((p) => p.x >= shown.x - 1e-6 && p.y >= shown.y - 1e-6 && p.x + p.width <= shown.x + shown.width + 1e-6 && p.y + p.height <= shown.y + shown.height + 1e-6);
        const apart = pieces.every((p, i) => pieces.every((q, j) => i === j || !meets(p, q)));
        const covers = want.every((w) => pieces.reduce<R[]>((ps, cut) => ps.flatMap((p) => subtract(p, cut)), [w]).every((rest) => Math.min(rest.width, rest.height) <= 1 + 1e-6));
        if (mine.length !== (want.length ? 1 : 0) || (r && (r.id !== `refuse:${e.id}:start` || !covers || !within || !apart || !largestOk || pieces.some((p) => p.width < 1 || p.height < 1))))
          fail("refused-edge-drawn", `seed ${seed} drag ${id}: ${e.id} refuses as ${JSON.stringify(mine.map((x) => [x.id, zoneOfT(x)]))}, drawn ${JSON.stringify(want)}`);
      }
      // And a bar's zone that refuses every drop of the item (no target of that zone) changes no other target; without
      // it (the zone not taking the kind) every target is the same.
      for (const e of s.edges) {
        if ((e.side !== "top" && e.side !== "bottom") || !e.accepts.includes(it.kind)) continue;
        for (const z of ["start", "center", "end"] as const) {
          if (!rs.some((r) => r.edge === e.id && r.zone === z) || all.some((t) => t.id.startsWith(`gap:${e.id}:${z}:`) || t.id === `strip:${e.id}:${z}`)) continue;
          const zoneAccepts = Object.fromEntries((["start", "center", "end"] as const).map((x) => [x, x === z ? [] : (e.zoneAccepts?.[x] ?? e.accepts)]));
          const s2: DockState = { ...s, edges: s.edges.map((x) => (x === e ? { ...x, zoneAccepts } : x)) };
          const key = (list: readonly DockDrop[]): string => JSON.stringify(list.map((t) => [t.id, t.hit]));
          if (key(all) !== key(targets(s2, id).filter((t) => !t.free))) fail("refused-owns", `seed ${seed} drag ${id}: the refused zone ${e.id}:${z} moves other targets`);
        }
      }
      // A reachable minimum: every docked target's largest piece is 12 px across by 24 px along, or the space it would
      // need beside it, in its own zone, is taken (another target, a refusal, the chrome, past the stage, or, but for a
      // column line, another drawn edge). Checked each way: the narrow side to 12, the long side to 24, each by a strip
      // of its whole length on one side. Growth over part of the length only (the library's fallback across, where a
      // home band keeps one end) is not asked for here: a unit test below pins it.
      const zones = targetZones(s, id);
      for (const t of all) {
        if (t.place.kind === "home" || t.place.kind === "none" || t.place.kind === "float" || t.strip) continue;
        const l = t.hit;
        if (Math.min(l.width, l.height) >= 12 - 1e-6 && Math.max(l.width, l.height) >= 24 - 1e-6) continue;
        const line = t.place.kind === "column";
        const ownEdge = t.place.kind === "gap" ? t.place.edge : null;
        const taken = [
          ...all.filter((o) => o !== t && !o.free).flatMap((o) => o.hits ?? [o.hit]),
          ...rs.flatMap((r) => r.hits ?? [r.hit]),
          ...fixedKeepClear(s),
          ...(line ? [] : Object.entries(seen.edges).filter(([eid, e]) => eid !== ownEdge && e.rect.width > 1e-6 && e.rect.height > 1e-6).map(([, e]) => e.rect)),
        ];
        const narrowX = l.width <= l.height;
        const zone = zones.get(t.id) ?? [];
        const inZone = (g: R): boolean => !zone.reduce<R[]>((ps, z) => ps.flatMap((p) => subtract(p, z)), [g]).some((p) => area(p) > 1e-6);
        const isFree = (g: R): boolean => inZone(g) && g.x >= s.stage.x - 1e-6 && g.y >= s.stage.y - 1e-6 && g.x + g.width <= s.stage.x + s.stage.width + 1e-6 && g.y + g.height <= s.stage.y + s.stage.height + 1e-6 && !taken.some((r) => meets(r, g));
        // The narrow side short of 12 (across), the long side short of 24 (along): on x when it is the side, else on y.
        for (const [onX, need] of [[narrowX, 12], [!narrowX, 24]] as const) {
          const d = need - (onX ? l.width : l.height);
          if (d <= 1e-6) continue;
          const sides = onX ? [{ ...l, x: l.x - d, width: d }, { ...l, x: l.x + l.width, width: d }] : [{ ...l, y: l.y - d, height: d }, { ...l, y: l.y + l.height, height: d }];
          const free = sides.filter(isFree);
          if (free.length) fail("min-hit", `seed ${seed} drag ${id}: ${t.id} ${JSON.stringify(l)} could take ${JSON.stringify(free[0])}`);
        }
      }
      // Preview = landing, from every piece of a docked target's zone.
      for (const t of ts) {
        if (t.place.kind === "home" || t.place.kind === "none" || !t.slot) continue;
        for (const h of zoneOfT(t)) {
          const landed = t.after({ x: h.x + h.width / 2, y: h.y + h.height / 2 }).layout.items[id]?.rect;
          if (!landed || !same(landed, t.slot)) fail("slot-not-landing", `seed ${seed} ${id} ${t.id}`);
        }
        // `hit` is the largest of the pieces.
        if (t.hits && !t.hits.some((h) => same(h, t.hit) && t.hits!.every((o) => o.width * o.height <= h.width * h.height + 1e-9))) fail("slot-not-landing", `seed ${seed} ${id} ${t.id}: hit isn't its largest piece`);
      }
      // The virtual edges: points either side of each column line, and down the rail where it lies or would lie, map to
      // exactly one target or refusal: never to nothing (a hole the float fills) and never to two.
      const virtualPoints: { x: number; y: number }[] = [];
      for (const side of ["left", "right"] as const) {
        if (!s.columns?.[side]?.accepts.includes(it.kind)) continue;
        const open = s.edges.filter((e) => e.side === side && e.column === true).flatMap((e) => seen.edges[e.id] ?? []).filter((x) => !x.folded && !x.rides && x.cross > 0);
        const xs = open.length ? open.flatMap((x) => [x.rect.x, x.rect.x + x.rect.width]) : [side === "left" ? seen.content.x : seen.content.x + seen.content.width];
        for (const x of xs) for (let y = seen.content.y + 3; y < seen.content.y + seen.content.height - 3; y += 6) virtualPoints.push({ x: x - 11, y }, { x: x + 11, y });
        const rail = seen.rails[side]?.rect ?? seen.railPlaces[side];
        if (!rail || !s.rails?.[side]?.accepts.includes(it.kind)) continue;
        const rx = seen.rails[side] ? rail.x + rail.width / 2 : side === "left" ? rail.x + 5 : rail.x + rail.width - 5;
        for (let y = rail.y + 3; y < rail.y + rail.height - 3; y += 6) virtualPoints.push({ x: rx, y });
      }
      const own = now.items[id];
      const ownRect = own?.edge && !own.floating ? own.rect : null;
      // A panel's body (but for a band at each end) is its column's, and no drop place: the float's.
      // An edge that doesn't take the kind (a thumbnail anchor) refuses its whole seen rect, its item's body included.
      const anyBody = Object.values(seen.items).filter((x) => x.edge && x.formKind === "open" && !x.floating && !!s.edges.find((e) => e.id === x.edge)?.accepts.includes(it.kind)).map((x) => ({ x: x.rect.x, y: x.rect.y + 12, width: x.rect.width, height: x.rect.height - 24 }));
      for (const pt of virtualPoints) {
        // The item's own rect is home's (the own-not-home category checks it).
        if (!inside(s.stage, pt) || inStrip(pt) || fixedKeepClear(s).some((c) => inside(c, pt)) || (ownRect && inside(ownRect, pt)) || anyBody.some((b) => inside(b, pt))) continue;
        points++;
        const hits = [...ts.filter((t) => inTarget(t, pt)).map((t) => t.id), ...rs.filter((x) => inTarget(x, pt)).map((x) => x.id)];
        if (hits.length === 0) fail("virtual-hole", `seed ${seed} drag ${id} at ${pt.x.toFixed(0)},${pt.y.toFixed(0)}`);
        else if (hits.length > 1) fail("virtual-overlap", `seed ${seed} drag ${id} at ${pt.x.toFixed(0)},${pt.y.toFixed(0)}: ${hits.join(", ")}`);
      }
      // What the user sees: until a target shows, the host draws the layout as it is now. Every point under an edge's
      // seen rect, the item's own edge too, maps to a target or a refusal: a stretch is owned by what is seen there, and
      // refuses where its owner has no slot. Panel bodies, fixed items and chrome stay no drop place.
      const fixedRects = Object.values(seen.items).filter((x) => x.fixed).map((x) => x.rect);
      for (const [eid, e] of Object.entries(seen.edges)) {
        if (e.rect.width < 1 || e.rect.height < 1) continue;
        for (let x = e.rect.x + 3; x < e.rect.x + e.rect.width - 1; x += 6)
          for (let y = e.rect.y + 3; y < e.rect.y + e.rect.height - 1; y += 6) {
            const pt = { x, y };
            if (!inside(s.stage, pt) || inStrip(pt) || [...fixedKeepClear(s), ...anyBody, ...fixedRects].some((r) => inside(r, pt)) || (ownRect && inside(ownRect, pt))) continue;
            points++;
            if (!ts.some((t) => inTarget(t, pt)) && !rs.some((r) => inTarget(r, pt))) fail("seen-hole", `seed ${seed} drag ${id} under ${eid} at ${x.toFixed(0)},${y.toFixed(0)}`);
          }
      }
      // A seen card of an edge that takes the kind, in a zone with a fitting slot (a target of that zone), is never a
      // refusal: the user sees the card there, and a drop there has a place.
      for (const [cid, card] of Object.entries(seen.items)) {
        const e = s.edges.find((x) => x.id === card.edge);
        if (cid === id || !e || card.fixed || card.floating || card.inMenu || card.rect.width < 1 || card.rect.height < 1) continue;
        const zone = card.zone ?? "start";
        if (!zoneTakes(e, zone, it.kind) || !ts.some((t) => t.place.kind === "gap" && t.place.edge === e.id && t.place.zone === zone)) continue;
        for (let x = card.rect.x + 3; x < card.rect.x + card.rect.width - 1; x += 6)
          for (let y = card.rect.y + 3; y < card.rect.y + card.rect.height - 1; y += 6) {
            const pt = { x, y };
            if (!inside(s.stage, pt) || inStrip(pt) || [...fixedKeepClear(s), ...fixedRects].some((r) => inside(r, pt)) || (ownRect && inside(ownRect, pt))) continue;
            points++;
            const refused = rs.filter((r) => inTarget(r, pt));
            if (refused.length) fail("seen-refused", `seed ${seed} drag ${id} over ${cid} (${e.id}:${zone}) at ${x.toFixed(0)},${y.toFixed(0)}: ${refused.map((r) => `${r.id}/${r.reason}`).join(", ")}`);
          }
      }
      // The gaps right beside the item's own place (2 and 6 px past either end, in its own zone) are the same move as
      // home: the pick there is home, never the float, nothing, nor another slot of its edge (another edge's owned band,
      // an empty rail's place at the side's boundary, may lie there).
      const ownEdge = own?.edge ? s.edges.find((x) => x.id === own.edge) : undefined;
      const ownSeen = own?.edge ? seen.edges[own.edge] : undefined;
      if (ownRect && ownEdge && ownSeen && !own!.inMenu && zoneTakes(ownEdge, own!.zone ?? "start", it.kind)) {
        const vertical = ownEdge.side === "left" || ownEdge.side === "right";
        const ext = zoneExtents(s, id, ownEdge.id).find((z) => z.zone === (own!.zone ?? "start"));
        const [o0, o1] = vertical ? [ownRect.y, ownRect.y + ownRect.height] : [ownRect.x, ownRect.x + ownRect.width];
        const others = Object.entries(seen.items).filter(([oid, x]) => oid !== id && x.edge !== ownEdge.id && !x.floating).map(([, x]) => x.rect);
        for (const along of [o0 - 2, o0 - 6, o1 + 2, o1 + 6])
          for (const f of [0.25, 0.5, 0.75]) {
            const pt = vertical ? { x: ownRect.x + ownRect.width * f, y: along } : { x: along, y: ownRect.y + ownRect.height * f };
            if (!ext || along < ext.a || along >= ext.b || !inside(ownSeen.rect, pt) || !inside(s.stage, pt) || inStrip(pt) || [...fixedKeepClear(s), ...fixedRects, ...others].some((r) => inside(r, pt))) continue;
            points++;
            const picked = targetAt<DockDrop>(all, pt);
            // On a bar or a toolbar rail the pointer takes the nearest landing: beside the own place a gap of its edge
            // is right where its landing is as near the point as the own rect, or overlaps it (the grab cuts there).
            const dAlong = (r: R): number => (vertical ? Math.max(0, r.y - pt.y, pt.y - r.y - r.height) : Math.max(0, r.x - pt.x, pt.x - r.x - r.width));
            const nearer = !byHalves(s, ownEdge) && !!picked?.slot && (dAlong(picked.slot) <= dAlong(ownRect) + 1 || overlapsAlong(picked.slot, ownRect, vertical));
            const ownEdgeSlot = picked?.place.kind === "gap" && picked.place.edge === ownEdge.id && !nearer;
            if (!picked || picked.free || ownEdgeSlot) fail("beside-own-not-home", `seed ${seed} drag ${id} at ${pt.x.toFixed(0)},${pt.y.toFixed(0)}: ${picked?.id ?? "nothing"}${rs.some((r) => inTarget(r, pt)) ? " (refused)" : ""}`);
          }
      }
      // Aim order: on every occupied edge that takes the kind, the item taken out, a point over a remaining item picks a
      // place beside it: in a panel column its leading half "before it" and its trailing half "after it"; on a bar or a
      // toolbar rail whichever of the two lands nearer the point (the nearest landing). The pick there lands the item in
      // that order among the edge's shown items, or is home where that order is the one seen now. A refusal is right
      // only where no target of the edge makes that order.
      for (const e of s.edges) {
        const le = seen.edges[e.id];
        if (!e.accepts.includes(it.kind) || !le || le.folded || le.rides || !liftItem(s, id).edges.some((x) => x.id === e.id)) continue;
        const vertical = e.side === "left" || e.side === "right";
        const along = (r: R): [number, number] => (vertical ? [r.y, r.y + r.height] : [r.x, r.x + r.width]);
        const shownOn = (l: DockLayout): string[] =>
          Object.entries(l.items)
            .filter(([, x]) => x.edge === e.id && !x.inMenu && !x.floating && !x.fixed && x.rect.width >= 1 && x.rect.height >= 1)
            .sort(([, a], [, b]) => along(a.rect)[0] - along(b.rect)[0])
            .map(([iid]) => iid);
        const seenOrder = shownOn(seen);
        const others = seenOrder.filter((x) => x !== id);
        const makes = (t: DockDrop, aimed: readonly string[], pt: { x: number; y: number }): boolean => {
          const o = shownOn(t.after(pt).layout);
          return o.includes(id) && aimed.filter((x) => o.includes(x)).join() === o.join();
        };
        others.forEach((nb, n) => {
          const card = seen.items[nb]!;
          if (!zoneTakes(e, card.zone ?? "start", it.kind)) return;
          const [c0, c1] = along(card.rect);
          // An open panel's body is no drop place: its halves are aimed at in the bands at its ends.
          const offs: [number, number] = card.formKind === "open" ? [6, c1 - c0 - 6] : [(c1 - c0) * 0.25, (c1 - c0) * 0.75];
          offs.forEach((off, half) => {
            const pt = vertical ? { x: card.rect.x + card.rect.width / 2, y: c0 + off } : { x: c0 + off, y: card.rect.y + card.rect.height / 2 };
            if (!inside(s.stage, pt) || inStrip(pt) || [...fixedKeepClear(s), ...fixedRects].some((r) => inside(r, pt))) return;
            points++;
            aimPoints++;
            const orderAt = (i: number): string[] => [...others.slice(0, i), id, ...others.slice(i)];
            const picked = targetAt<DockDrop>(all, pt);
            const at = `seed ${seed} drag ${id} ${half ? "after" : "before"} ${nb} on ${e.id} at ${pt.x.toFixed(0)},${pt.y.toFixed(0)}: ${picked?.id ?? "nothing"}`;
            const mine = (t: DockDrop | null): boolean => t?.place.kind === "gap" && t.place.edge === e.id;
            // Another edge owns the point (space ownership: an empty bar's band over a column's top, a column line's
            // band over a narrow column): its pick, not this edge's.
            if (picked && !picked.free && !mine(picked) && picked.place.kind !== "home") return;
            // The aim: in a panel column the half (leading: before it; trailing: after it). On a bar or a toolbar rail
            // the nearest landing of the two places beside the neighbor, either where they are as near or overlap
            // (the grab decides there: `aimCut`).
            const halves = byHalves(s, e);
            const landings = (aimedOrder: readonly string[]): R[] =>
              [...(aimedOrder.join() === seenOrder.join() && ownRect ? [ownRect] : []), ...ts.filter((t) => mine(t) && makes(t, aimedOrder, pt)).flatMap((t) => (t.after(pt).layout.items[id] ? [t.after(pt).layout.items[id]!.rect] : []))];
            const p = vertical ? pt.y : pt.x;
            const dist = (rs: readonly R[]): number => Math.min(...rs.map((r) => Math.max(0, along(r)[0] - p, p - along(r)[1])));
            if (!halves) {
              // The nearest landing of every place of the edge (its own rect for home): the pick's is one of the
              // nearest, or overlaps one (two overlapping landings are cut at the grab).
              const all = [...(ownRect && seenOrder.includes(id) ? [ownRect] : []), ...ts.filter((t) => mine(t) && t.slot).map((t) => t.slot!)];
              const best = dist(all);
              const nearest = all.filter((r) => dist([r]) <= best + 2);
              // The pick's place is its order: of the places that make it (zones apart, home's own rect), the nearest.
              const pickOrder = picked?.place.kind === "home" ? seenOrder : mine(picked) ? shownOn(picked!.after(pt).layout) : null;
              const pickLandings = pickOrder ? landings(pickOrder) : [];
              const overlapsNearest = pickLandings.some((l) => nearest.some((r) => along(r)[0] < along(l)[1] - 0.5 && along(l)[0] < along(r)[1] - 0.5));
              // (An overlap is cut at the grab, kept within half a pitch of it: the pick's landing no further than that.)
              if (!pickLandings.length || (dist(pickLandings) > best + 2 && !(overlapsNearest && dist(pickLandings) <= SPOT_PITCH / 2))) fail("aim-order", `${at} (its order's nearest landing ${pickLandings.length ? dist(pickLandings).toFixed(1) : "none"} px away, the nearest ${best.toFixed(1)} px)`);
              return;
            }
            const aims = [orderAt(n + half)];
            const wants = aims.map((a) => a.join(" ")).join(" or ");
            if (aims.some((a) => a.join() === seenOrder.join()) && picked?.place.kind === "home") return;
            if (aims.every((a) => a.join() === seenOrder.join())) {
              fail("aim-order", `${at} (want home)`);
              return;
            }
            if (mine(picked) && aims.some((a) => makes(picked!, a, pt))) return;
            // Not this edge's slot of that order: right only where none of its targets makes the order.
            if (mine(picked) || aims.some((a) => a.join() !== seenOrder.join() && ts.some((t) => mine(t) && makes(t, a, pt)))) fail("aim-order", `${at} (want ${wants})`);
          });
        });
      }
      for (const e of s.edges) {
        if (!e.accepts.includes(it.kind)) continue;
        const le = seen.edges[e.id];
        // An edge the lift deletes (the item's own column, a dynamic column left empty) offers no place: its seen rect
        // is home's (the own rect) or nothing.
        if (!le || le.folded || le.rides || !liftItem(s, id).edges.some((x) => x.id === e.id)) continue;
        // An empty edge that doesn't open to the kind (a tray column to a toolbar) has no tiles for it.
        if (le.stack.items.length === 0 && !opensEmpty(s, e, it.kind)) continue;
        const vertical = e.side === "left" || e.side === "right";
        // The edge's band: its seen rect, at least 12 px deep inward (an empty edge has none).
        const r = le.rect;
        const depth = Math.max(vertical ? r.width : r.height, 12);
        const band: R = vertical
          ? { x: e.side === "left" ? r.x : r.x + r.width - depth, y: r.y, width: depth, height: r.height }
          : { x: r.x, y: e.side === "top" ? r.y : r.y + r.height - depth, width: r.width, height: depth };
        const len = vertical ? band.height : band.width;
        const a0 = vertical ? band.y : band.x;
        // The zones as the model tiles them: thirds where zones only align, the solver's spans where items fill.
        const extents = zoneExtents(s, id, e.id);
        // Fixed items, other edges and chrome take their own rects: not this edge's points.
        const others = Object.entries(seen.edges).filter(([oid, o]) => oid !== e.id && o.rect.width > 0 && o.rect.height > 0).map(([, o]) => o.rect);
        const fixed = Object.values(seen.items).filter((x) => x.edge === e.id && x.fixed).map((x) => x.rect);
        // Panel bodies, but for a band at each end, aren't drop places.
        const bodies = Object.entries(seen.items).filter(([bid, x]) => bid !== id && x.edge === e.id && x.formKind === "open").map(([, x]) => (vertical ? { x: x.rect.x, y: x.rect.y + 12, width: x.rect.width, height: x.rect.height - 24 } : x.rect));
        for (let k = 3; k < len - 3; k += 6) {
          const along = a0 + k;
          const cross = vertical ? band.x + band.width / 2 : band.y + band.height / 2;
          const pt = vertical ? { x: cross, y: along } : { x: along, y: cross };
          if (inStrip(pt) || [...others, ...fixed, ...bodies, ...fixedKeepClear(s)].some((o) => inside(o, pt))) continue;
          if (ownRect && !inside(ownRect, pt) && Object.values(seen.items).some((x) => x !== own && x.edge && x.edge !== e.id && inside(x.rect, pt))) continue;
          points++;
          const zone = extents.find((z) => along >= z.a - 1e-9 && along < z.b - 1e-9)?.zone ?? null;
          const hitT = ts.filter((t) => inTarget(t, pt));
          const hitR = rs.filter((x) => inTarget(x, pt));
          const mine = hitT.filter((t) => {
            const ez = edgeZoneOf(s, now, id, t);
            return ez.edge === e.id || (t.place.kind === "home" && ez.edge === null);
          });
          const mineR = hitR.filter((x) => x.edge === e.id);
          const at = `seed ${seed} drag ${id} ${e.id} at ${pt.x.toFixed(0)},${pt.y.toFixed(0)}`;
          if (ownRect && inside(ownRect, pt)) {
            // Every target counts here, `home:<id>` too: a home slot elsewhere (the column line beside the item's own
            // column) needn't cover the own rect.
            // On a bar or a toolbar rail the own place is home's up to the aim cut beside it: past it a gap of its own
            // edge may hold the point only where its landing is as near the point along the edge as home's (the own
            // rect, which holds the point: so the gap's landing holds it too).
            const homeT = all.filter((t) => inTarget(t, pt));
            const dHere = (r: R): number => (vertical ? Math.max(0, r.y - pt.y, pt.y - r.y - r.height) : Math.max(0, r.x - pt.x, pt.x - r.x - r.width));
            const cutHere = (t: DockDrop): boolean => !byHalves(s, e) && t.place.kind === "gap" && t.place.edge === e.id && !!t.slot && dHere(t.slot) <= dHere(ownRect) + 0.5;
            if (!homeT.length || homeT.some((t) => t.place.kind !== "home" && !cutHere(t)) || hitR.length) fail("own-not-home", `${at}: ${[...homeT.map((t) => t.id), ...hitR.map((x) => x.id)].join(", ") || "nothing"}`);
            continue;
          }
          const count = hitT.length + hitR.length;
          if (count === 0) {
            fail("hole", at);
            continue;
          }
          if (count > 1) {
            fail("overlap", `${at}: ${[...hitT.map((t) => t.id), ...hitR.map((x) => x.id)].join(", ")}`);
            continue;
          }
          // One tile of another edge (a corner a full bar owns, a column line, the rail) owns the point: fine.
          const one = mine[0] ?? null;
          if (!one && !mineR[0]) continue;
          // Home's tile may run across zones: the stretches beside the item with no slot of their own are home's.
          if (one?.place.kind === "home") continue;
          // On a bar or a toolbar rail the aim order cuts across zones by landings (`aimCut`): a gap of this edge may
          // hold a point of another zone's extent, where `lanes()` (the one answer) docks there in that gap's zone.
          if (one && !byHalves(s, e) && one.place.kind === "gap" && laneZoneAt(e.id, pt) === one.place.zone) continue;
          const oneZone = one ? edgeZoneOf(s, now, id, one).zone : (mineR[0]?.zone ?? null);
          if (oneZone !== null && zone !== null && oneZone !== zone) fail("other-zone", `${at} (${zone}): ${[...hitT.map((t) => t.id), ...hitR.map((x) => x.id)].join(", ")}`);
        }
      }
    }
  }
  return { points, aimPoints, stripPoints, counts, examples };
}

/** No failure of any kind (before the one target model: 8159 holes, 4021 overlaps, 14849 other-zone, 2667 own-not-home). */
export const KNOWN: Record<Failure, number> = { hole: 0, overlap: 0, "other-zone": 0, "own-not-home": 0, "slot-not-landing": 0, "duplicate-id": 0, "virtual-hole": 0, "virtual-overlap": 0, "refusal-order": 0, "lost-slot": 0, "refused-owns": 0, "seen-hole": 0, "seen-refused": 0, "beside-own-not-home": 0, "aim-order": 0, "strip-owned": 0, "refused-edge-drawn": 0, "min-hit": 0 };

/** Every edge renamed to an id with ":" in it: the same targets and refusals, under the renamed ids. */
export function colonRenameDiffs(seeds: readonly number[]): string[] {
  const out: string[] = [];
  const J = JSON.stringify;
  for (const seed of seeds) {
    const s = modelState(seed);
    const real = new Set(s.edges.map((e) => e.id));
    const renamed = (id: string): string => id.replace(/^(gap|strip|refuse):([^:]+)/, (all, kind: string, edge: string) => (real.has(edge) ? `${kind}:x:${edge}` : all));
    const s2: DockState = { ...s, edges: s.edges.map((e) => ({ ...e, id: `x:${e.id}` })) };
    for (const id of Object.keys(s.items)) {
      if (s.items[id]!.fixed || s.items[id]!.closed) continue;
      const a = J([targets(s, id).map((t) => [renamed(t.id), t.hit, t.slot]), refusals(s, id).map((r) => [renamed(r.id), r.hit, r.reason])]);
      const b = J([targets(s2, id).map((t) => [t.id, t.hit, t.slot]), refusals(s2, id).map((r) => [r.id, r.hit, r.reason])]);
      if (a !== b) out.push(`seed ${seed} drag ${id}`);
    }
  }
  return out;
}

// The heavy sweeps run in chunks of at most 100 seeds, each its own test with its own timeout, so no single test runs
// long on a slow runner. The same seeds as one sweep; the point counts are summed and checked after the last chunk.
export const SWEEP_TIMEOUT = 120_000;
export const chunks = (n: number, size = 100): number[][] => Array.from({ length: Math.ceil(n / size) }, (_, c) => Array.from({ length: Math.min(size, n - c * size) }, (_, i) => c * size + i + 1));
export const range = (seeds: readonly number[]): string => `seeds ${seeds[0]}–${seeds.at(-1)}`;
type Totals = { points: number; aimPoints: number; stripPoints: number };
/** One chunk's run: its counts at zero, its points added to `totals`. */
export const sweep = (totals: Totals, label: string, seeds: readonly number[], flush: boolean, middle: boolean, railDrop: boolean): void => {
  const r = propertyCheck(seeds, flush, middle, railDrop);
  // eslint-disable-next-line no-console -- the model's report, printed only when MODEL_REPORT asks for it
  if (process.env.MODEL_REPORT) console.log(JSON.stringify({ label, flush, middle, railDrop, points: r.points, aimPoints: r.aimPoints, stripPoints: r.stripPoints, counts: r.counts }), "\n" + r.examples.join("\n"));
  totals.points += r.points;
  totals.aimPoints += r.aimPoints;
  totals.stripPoints += r.stripPoints;
  for (const k of Object.keys(KNOWN) as Failure[]) expect(r.counts[k], `${label}${k}: ${r.examples.filter((x) => x.startsWith(k)).slice(0, 5).join(" | ")}`).toBeLessThanOrEqual(KNOWN[k]);
};
export const totals = (): Totals => ({ points: 0, aimPoints: 0, stripPoints: 0 });

/** The windows whose columns split panels in halves, inset or flush: 300 seeds. */
export function bandSweep(flush: boolean): void {
  const all = totals();
  for (const seeds of chunks(300)) {
    it(`windows whose columns and column templates split panels in halves (hitBand "middle")${flush ? ", flush" : ""}, keep every category at zero, ${range(seeds)}`, () => sweep(all, flush ? "flush " : "", seeds, flush, true, false), SWEEP_TIMEOUT);
  }
  it(`hitBand "middle"${flush ? ", flush" : ""}: the sweep reaches enough points`, () => {
    expect(all.points).toBeGreaterThan(1000);
    expect(all.aimPoints).toBeGreaterThan(200);
  });
}
