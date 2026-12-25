/** The checks of a drag's zones and its hold, on one basis. See ./placement. */
import { contains, distance, type Point } from "../../index";
import { sameData } from "../harness";
import type { PlacementHold, PlacementLayout, PlacementRefusal } from "../solver";
import { areaOf, convex, spanOf } from "./rule";
import { NO_SCROLL, spot, type HitRun } from "./run";

const same = (a: PlacementHold | null, b: PlacementHold | null): boolean => sameData(a, b);
const told = (hold: PlacementHold | null): string => (hold ? `${hold.place} from ${spot(hold.from)}` : "nothing");

/** The zones as listed: convex, and each on its target. */
export function checkShapes<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>({ rule, hit, check, solver, drag, basis }: HitRun<S, K, P, L, R>): void {
  const targets = new Map(hit.targets.map((t) => [t.id, t.hit]));
  for (const zone of rule.all) {
    const name = zone.place === null ? `home's zone on ${zone.target}` : solver.placeKey(zone.place);
    if (areaOf(zone.shape) > 0) check("zones-convex", convex(zone.shape), () => `${name} is ${zone.shape.map(spot).join(" ")}`);
    const target = targets.get(zone.target);
    check("zones-on-targets", !!target && zone.shape.every((p) => contains(target, p)), () => `${name} runs past its target ${zone.target}, ${JSON.stringify(target)}`);
  }
  const again = [...solver.candidates(drag, basis).zones].sort((a, b) => a.layer - b.layer);
  check("fixed-map", sameData(again, hit.zones.slice(drag.home ? 1 : 0)), () => "the solver lists other zones when asked again");
}

/** Over every closed pane of the frame drawn, for nothing held and for home: nothing is taken, and the frame stays. */
export function checkInert<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>({ hit, check, solver, drag, basis }: HitRun<S, K, P, L, R>): void {
  const holds: (PlacementHold | null)[] = [null, ...(drag.home ? [{ place: "home", from: { x: drag.home.x, y: drag.home.y } }] : [])];
  for (const hold of holds) {
    const { layout } = hit.drawn(hold);
    for (const subject of solver.subjects(drag.lift.state)) {
      const r = subject.kind === "pane" ? layout.closed?.(subject.pane) : null;
      const p = r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      if (!p || layout.inertAt?.(p) === undefined) continue;
      check("inert-moves-nothing", same(hit.hold(hold, p), basis === "lift" ? null : hold) && (hold !== null || hit.placeAt(p) === null), () => `over a closed pane at ${spot(p)}, ${told(hold)} went to ${told(hit.hold(hold, p))}`);
    }
  }
}

/** Each sample point against the rule, from nothing held, at the scroll the content is at (`offset`). */
export function checkPoints<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: HitRun<S, K, P, L, R>, points: readonly Point[], offset: Point): void {
  const { rule, hit, check, solver, drag } = run;
  for (const p of points) {
    const under = { x: p.x + offset.x, y: p.y + offset.y };
    const want = rule.at(under);
    if (want.tie) continue;
    const got = hit.placeAt(p);
    const read = hit.read(hit.hold(null, p), p);
    const at = `at ${spot(p)}${offset === NO_SCROLL ? "" : ` scrolled by ${spot(offset)}`}`;
    check("zone-rule", got === want.key && !want.doubled, () => `${at}: ${got}, the rule says ${want.key}${want.doubled ? ", and two zones of a layer lie there" : ""}`);
    if (offset !== NO_SCROLL) check("scroll-moves-the-content", got === want.key, () => `${at}: ${got}, the content there reads ${want.key}`);
    if (got !== null && got !== "home") {
      const held = hit.heldOf(got);
      check("existence", held?.kind === "place" && drag.after(held.place).refusal === null, () => `${at}: ${got} is offered but refused`);
    }
    if (want.refused !== null) {
      const code = drag.after(want.refused).refusal?.code;
      const named = read.refused !== null && solver.placeKey(read.refused) === solver.placeKey(want.refused);
      check("existence", got === null && read.held === null && named, () => `${at}: over the refused ${solver.placeKey(want.refused!)} the read is ${JSON.stringify(read)}`);
      if (code === "withheld") check("withheld-refused", named && hit.release(hit.hold(null, p)).state === drag.lift.state, () => `${at}: over a withheld place the release is not the lift`);
    }
  }
}

/** Every place that gives the lift back is home all over its zone. */
export function checkHome<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: HitRun<S, K, P, L, R>): void {
  const { rule, hit, check, solver, drag, randomIn, scrollTo } = run;
  for (const zone of rule.all) {
    if (zone.place === null || !rule.live(zone) || !rule.givesLift(zone.place)) continue;
    for (let i = 0; i < 12; i++) {
      const p = randomIn(spanOf(zone.shape));
      const want = rule.at(p);
      // Over another place above it the point is that place's.
      if (!rule.inside(zone, p) || want.tie || (want.zone !== zone && want.zone?.place !== null)) continue;
      // The content point under the middle of the area, so it is shown wherever the zone lies.
      const middle = { x: drag.area.x + drag.area.width / 2, y: drag.area.y + drag.area.height / 2 };
      const shown = drag.lift.layout.content !== undefined || drag.base.layout.content !== undefined ? middle : p;
      scrollTo({ x: p.x - shown.x, y: p.y - shown.y });
      check("lift-equals-home", hit.placeAt(shown) === "home" && hit.release(hit.hold(null, shown)).state === drag.lift.state, () => `${solver.placeKey(zone.place!)} gives the lift back but reads ${hit.placeAt(shown)} at ${spot(p)}`);
    }
  }
  scrollTo(NO_SCROLL);
}

/** Walks and sweeps: a still pointer, what each frame draws and commits, and each place met once. */
export function checkPaths<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: HitRun<S, K, P, L, R>): void {
  const { hit, check, drag, basis, rnd, randomIn } = run;
  const { area, lift, base } = drag;
  const FAR = { x: area.x - 1e5, y: area.y - 1e5 };
  for (let walk = 0; walk < 4; walk++) {
    let p = randomIn(area);
    let state: PlacementHold | null = null;
    for (let i = 0; i < 40; i++) {
      p = { x: p.x + (rnd() - 0.5) * 60, y: p.y + (rnd() - 0.5) * 60 };
      if (!contains(area, p)) p = randomIn(area);
      const from: PlacementHold | null = state;
      const inert = hit.drawn(from).layout.inertAt?.(p) !== undefined;
      state = hit.hold(from, p);
      const fresh = hit.hold(null, p);
      if (inert) check("inert-moves-nothing", same(state, basis === "lift" ? null : from) && hit.read(state, p).refused === null, () => `over what is painted at ${spot(p)} the hold went from ${told(from)} to ${told(state)}`);
      check("stillness", same(hit.hold(state, p), state), () => `a still pointer at ${spot(p)} changed ${told(state)} to ${told(hit.hold(state, p))}`);
      check("stillness", same(hit.hold(hit.hold(state, FAR), p), fresh), () => `away and back to ${spot(p)} reads other than from nothing held`);
      const held = state === null ? null : hit.heldOf(state.place);
      const preview = held?.kind === "place" ? drag.after(held.place) : null;
      const drawn = basis === "lift" ? lift : state === null ? base : (preview ?? lift);
      check("shown-equals-landed", preview?.refusal == null && hit.drawn(state) === drawn && hit.release(state) === (preview ?? drag.after(null)), () => `at ${spot(p)}, holding ${told(state)}, the frame or the release is another place's`);
    }
  }
  /** The least layer a place's zones lie on. */
  const layerOf = (place: string): number => Math.min(...hit.zones.filter((z) => z.place !== null && run.solver.placeKey(z.place) === place).map((z) => z.layer));
  for (let sweep = 0; sweep < 6; sweep++) {
    const [a, b] = [randomIn(area), randomIn(area)];
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.5));
    const met: string[] = [];
    let state: PlacementHold | null = null;
    for (let i = 0; i <= steps; i++) {
      state = hit.hold(state, { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
      if (state && met.at(-1) !== state.place) met.push(state.place);
    }
    // A zone that shows over another parts it in two: meeting that one again past it is no second pass.
    const twice = met.filter((m, i) => m !== "home" && met.indexOf(m) < i && !met.slice(met.lastIndexOf(m, i - 1) + 1, i).some((over) => over === "home" || layerOf(over) < layerOf(m)));
    check("one-pass", twice.length === 0, () => `a sweep from ${spot(a)} to ${spot(b)} met ${met.join(" > ")}`);
  }
}

/** What keeps a held place, and what does not. */
export function checkMeasures<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: HitRun<S, K, P, L, R>, points: readonly Point[]): void {
  const { rule, hit, check, drag, basis, measures, rnd, randomIn } = run;
  const { area, home, lift } = drag;
  const { edge, travel, cap } = measures;
  /** A point an even draw inside the ellipse of `rx` and `ry` about `p`. */
  const about = (p: Point, rx: number, ry: number): Point => {
    const [angle, far] = [rnd() * 2 * Math.PI, Math.sqrt(rnd()) * 0.9];
    return { x: p.x + Math.cos(angle) * rx * far, y: p.y + Math.sin(angle) * ry * far };
  };
  const inert = (state: PlacementHold, p: Point): boolean => hit.drawn(state).layout.inertAt?.(p) !== undefined;
  const overHome = (p: Point): boolean => !!home && contains(home, p, 0);
  const groupAt = (p: Point): string | undefined => rule.all.find((zone) => zone.group && rule.inside(zone, p))?.group;
  for (const a of points.slice(0, 80)) {
    const { zone, key, tie } = rule.at(a);
    if (tie || !zone || key === null || key === "home") continue;
    const taken = hit.hold(null, a)!;
    const kept = (p: Point, by: string): void => {
      if (!contains(area, p) || inert(taken, p)) return;
      check("hold-measures", hit.hold(taken, p)?.place === key, () => `${key} taken at ${spot(a)} is let go at ${spot(p)}, within the ${by} measure`);
    };
    const span = spanOf(zone.shape);
    for (let i = 0; i < 4; i++) kept(about(a, Math.min(edge, cap * span.width), Math.min(edge, cap * span.height)), "edge");
    if (!zone.group) continue;
    for (let i = 0; i < 4; i++) {
      const p = about(a, Math.min(travel, cap * span.width), Math.min(travel, cap * span.height));
      if (groupAt(p) === zone.group && !overHome(p)) kept(p, "travel");
    }
  }
  /** Whether `key` shows on the map within the edge measure of `p`. */
  const near = (p: Point, key: string): boolean => {
    for (let dx = -edge; dx <= edge; dx += 0.5) for (let dy = -edge; dy <= edge; dy += 0.5) if (hit.placeAt({ x: p.x + dx, y: p.y + dy }) === key) return true;
    return false;
  };
  for (let i = 0; i < 48; i++) {
    const q = randomIn(area);
    // Half the pairs a short way apart: past the edge measure, within what the travel measure would keep.
    const p = i % 2 === 0 ? about(q, 3 * edge, 3 * edge) : randomIn(area);
    const taken = hit.hold(null, q);
    if (!taken || taken.place === "home" || !contains(area, p) || inert(taken, p)) continue;
    const group = hit.zones.find((zone) => zone.place !== null && run.solver.placeKey(zone.place) === taken.place)?.group;
    const now = hit.placeAt(p);
    const held = hit.hold(taken, p);
    if (now === taken.place || (group && groupAt(p) === group && !overHome(p) && Math.abs(p.x - q.x) < travel && Math.abs(p.y - q.y) < travel)) continue;
    // A pane seen closed takes no drop: over it the hold stays by that rule.
    const at = now === null ? null : hit.targets.find((t) => t.id === rule.at(p).zone?.target)?.at;
    if (basis === "base" && at != null && lift.layout.closed?.(at) && hit.drawn(taken).layout.closed?.(at)) continue;
    check("hold-measures", held?.place !== taken.place || near(p, taken.place), () => `${taken.place} taken at ${spot(q)} is kept at ${spot(p)}, past both measures`);
  }
}

/** Outside the area nothing is taken, and one held is let go: content scrolled out of sight is not there. */
export function checkOutside<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>({ hit, check, drag, rnd, scrollTo, reach, measures }: HitRun<S, K, P, L, R>): void {
  const { area } = drag;
  if (!reach) return;
  for (let i = 0; i < 24; i++) {
    scrollTo({ x: rnd() * reach.x, y: rnd() * reach.y });
    const inside = { x: area.x + rnd() * area.width, y: area.y + rnd() * area.height };
    const past = { x: rnd() < 0.5 ? area.x - measures.edge - 1 - rnd() * 40 : area.x + area.width + measures.edge + 1 + rnd() * 40, y: inside.y };
    check("scroll-moves-the-content", distance(area, past) > 0 && hit.placeAt(past) === null && hit.hold(hit.hold(null, inside), past) === null, () => `outside the area, at ${spot(past)}, ${hit.placeAt(past)} is read`);
  }
  scrollTo(NO_SCROLL);
}
