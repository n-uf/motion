/** The free stretches of a bar or a toolbar rail, and the fixed spots over them: at a pitch, and over a neighbor itself. */
import { EPS, type Axis, type Rect } from "@n-uf/placement";
import { len, lo, zoneIn } from "../aim";
import { isSideBar } from "../helpers";
import type { DockLayout, DockState, Zone } from "../model";
import { landsAt, neighbors, onEdge, slideRoom, type SlideEdge, type SlideRoom } from "../slide";
import type { DockDrop } from "../targets";
import { mid, nonNeg, type Raw } from "./base";
import type { DockLaneOptions } from "./types";

/** One bar or toolbar rail as its free stretches read it (`SlideEdge`), with its gap and the spots it already has. */
interface StretchEdge extends SlideEdge {
  readonly gap: number;
  /** The spots this edge already has (from `targets()`). */
  readonly mine: readonly Raw[];
}

/**
 * One free stretch: the room a drop between two neighbors makes (`slideRoom`: flush after the neighbor before it, flush
 * before the one after it, each in the form the drop leaves it in), the zones a dock there takes, and its place.
 */
interface Stretch extends Omit<SlideRoom, "before" | "after"> {
  /** The neighbors either side, as the drop finds them (the held item lifted), drawn as seen. */
  readonly before: { readonly id: string; readonly r: Rect } | undefined;
  readonly after: { readonly id: string; readonly r: Rect } | undefined;
  /** The room itself, as `slideRange` reads it. */
  readonly room: SlideRoom;
}

/**
 * Every free stretch of every bar and toolbar rail (a compact edge) that has spots, in order along each: between the
 * items as the drop finds them, the layout with the held item lifted. Its room goes back to its stretch (a placed
 * neighbor stays where it is drawn, `lift`), so every other item lies where the person sees it. A stretch is the room
 * a drop there makes, not only the room as seen: where the edge has no room for the item beside a neighbor's form as
 * seen, the drop steps that neighbor (or another item) down to a shorter form, and the stretch runs from flush after
 * the neighbor before it to flush before the one after it as the drop leaves them. `lifted` is `liftedLayout`'s, solved
 * once per lift. `visit` is called once per edge and gives what to do with each of its stretches.
 */
export function stretches(state: DockState, dragged: string, options: DockLaneOptions, seen: DockLayout, lifted: DockLayout, raws: readonly Raw[], visit: (edge: StretchEdge) => (stretch: Stretch) => void): void {
  if (!state.items[dragged]) return;
  const prev = options.previous ? { previous: options.previous } : {};
  const base = lifted;
  for (const e of state.edges) {
    const bar = e.side === "top" || e.side === "bottom";
    if (!bar && !e.compact && !isSideBar(state, e)) continue;
    const axis: Axis = bar ? "x" : "y";
    const mine = raws.filter((r) => r.edge === e.id);
    const drawn = base.edges[e.id] ?? seen.edges[e.id];
    if (mine.length === 0 || !drawn) continue;
    const others = onEdge(base, e.id, dragged, axis);
    const run: StretchEdge = { state, dragged, e, axis, base, drawn: drawn.rect, gap: nonNeg(e.gap), middle: mid(drawn.rect, axis), mine, fixed: others.filter((o) => state.items[o.id]?.fixed), prev };
    const each = visit(run);
    // The held item's length where no dock in a stretch lands there: a landing on this edge.
    const w = len(mine[0]!.landing, axis);
    for (let i = 0; i <= others.length; i++) {
      const before = others[i - 1];
      const after = others[i];
      // The room the drop makes, not only the room as seen (`slideRoom`): a dock here keeping no space, laid out, its
      // neighbors in the forms it leaves them in (a neighbor steps down to a shorter form where the edge has no room for
      // the item beside its form as seen) and the item in its own. The forms don't depend on the space a dock keeps
      // (space comes out of the spare length), so every dock in the stretch finds them so. The one room the tiles cut
      // a place over free room from.
      const room = slideRoom(run, before?.id, after?.id, others.slice(0, i).map((o) => o.id), w);
      if (room) each({ ...room, before, after, room });
    }
  }
}

/**
 * Spots at `pitch` over the free stretches of a bar or a toolbar rail (a compact edge), along its axis: the room a drop
 * between two items makes (`stretches`; an empty one: its whole length less its padding), a start-zone dock keeping `space` before it where the
 * stretch follows a start item (or the edge's start), an end-zone dock keeping `space` after it where it precedes an end
 * item (or the edge's end). Kept only where the drop lands where it was aimed (within 1 px) and not on another spot's
 * landing. A stretch too short for the item has none, nor one bounded on both sides by zones the item cannot dock in
 * (no start-zone item or edge start before it, no end-zone item or edge end after it: no zone can take it).
 */
export function pitchedSpots(state: DockState, dragged: string, options: DockLaneOptions, seen: DockLayout, lifted: DockLayout, raws: readonly Raw[], pitch: number): Raw[] {
  const out: Raw[] = [];
  stretches(state, dragged, options, seen, lifted, raws, (run) => {
    const { e, axis, gap, middle } = run;
    const taken = run.mine.map((r) => r.landing);
    /**
     * One spot: a dock in `zone` before its `at`-th item keeping `space` (`DockPlace.space`), kept if it lands at `x0`
     * (within 1 px), every fixed item stays put, and it is not on another spot's landing. `flush` names the neighbor a
     * stretch's end lies against. Whether it was kept.
     */
    const emit = (zone: Zone, at: number, space: number, x0: number, flush?: string): boolean => {
      const hit = landsAt(run, { edge: e.id, zone, at, space }, x0);
      if (!hit) return false;
      const { next, layout } = hit;
      const landed = layout.items[dragged]!;
      // A stretch's end lies against its neighbor as dropped.
      const nb = flush !== undefined ? layout.items[flush] : undefined;
      if (nb && Math.abs(lo(nb.rect, axis) + len(nb.rect, axis) + gap - lo(landed.rect, axis)) > 1 && Math.abs(lo(landed.rect, axis) + len(landed.rect, axis) + gap - lo(nb.rect, axis)) > 1) return false;
      const n = neighbors(layout, e.id, dragged, axis);
      if (taken.some((r) => Math.abs(lo(r, axis) - lo(landed.rect, axis)) < pitch / 2)) return true;
      taken.push(landed.rect);
      const result = { state: next, layout };
      const kept = Math.round(next.items[dragged]?.space ?? 0);
      const target: DockDrop = { id: `pitch:${e.id}:${zone}:${at}:${Math.round(space)}`, priority: 2, hit: landed.rect, slot: landed.rect, item: dragged, place: { kind: "gap", edge: e.id, zone, at }, after: () => result };
      // Keyed by its neighbors and how many pitches it keeps from the one it is spaced from (a stretch's end keeping
      // some: the neighbor it lies against): stable while they stay.
      const id = `${e.id}/${zone}/${n.before}|${n.next}@${flush !== undefined && kept > 0 ? `to:${flush}` : Math.round(kept / pitch)}`;
      out.push({ lane: e.id, edge: e.id, axis, id, ...n, landing: landed.rect, layout, target, hit: landed.rect, pitched: true });
      return true;
    };
    return ({ a, b, w, zones, atOf, spaceAt, before, after }) => {
      // The stretch's two ends, the item flush against each neighbor (or the edge's end), the near zone first. Each is a
      // spot of the stretch's own: on the held item's own stretch the plain dock beside a neighbor is its own place.
      const end = (x0: number, order: readonly Zone[], flush: string): void => {
        for (const zone of order) if (spaceAt(zone, x0) >= -EPS && emit(zone, atOf(zone), Math.max(0, spaceAt(zone, x0)), x0, flush)) return;
      };
      end(a, zones, before?.id ?? "^");
      if (b - w > a + EPS) end(b - w, [...zones].reverse(), after?.id ?? "$");
      if (b - a < w + pitch) return;
      for (let x0 = a + pitch; x0 + w <= b - pitch + EPS; x0 += pitch) {
        const zone: Zone = x0 + w / 2 < middle ? "start" : "end";
        if (!zones.includes(zone)) continue;
        emit(zone, atOf(zone), spaceAt(zone, x0), x0);
      }
    };
  });
  return out;
}

/**
 * Where the pointer stops decides: over a stretch's free room a dock consumes the room (its ends and pitched or sliding
 * spots, the neighbors staying put), and over a neighbor itself the item takes that neighbor's place and the neighbor
 * gives way by the item's length. These are the takeover spots, one per neighbor of a stretch on its zone's side: the
 * item at the start of the start-zone item after the stretch, or at the end of the end-zone item before it, keeping the
 * space that puts it there (the neighbor keeps no room, `moveTo`). So passing a neighbor longer than the room beside
 * it, the landings either side are never further apart than the item, and the item stays at the hand. Kept where it
 * lands there with every fixed item kept and not on another spot's landing.
 */
export function takeoverSpots(state: DockState, dragged: string, options: DockLaneOptions, seen: DockLayout, lifted: DockLayout, raws: readonly Raw[], pitch: number): Raw[] {
  const out: Raw[] = [];
  stretches(state, dragged, options, seen, lifted, raws, (run) => {
    const { e, axis } = run;
    const taken = [...run.mine.map((r) => r.landing)];
    const emit = (zone: Zone, at: number, space: number, x0: number, nb: string): void => {
      const hit = landsAt(run, { edge: e.id, zone, at, space }, x0);
      if (!hit) return;
      const { next, layout } = hit;
      const landed = layout.items[dragged]!;
      if (taken.some((r) => Math.abs(lo(r, axis) - lo(landed.rect, axis)) < pitch / 2)) return;
      taken.push(landed.rect);
      const n = neighbors(layout, e.id, dragged, axis);
      const result = { state: next, layout };
      const target: DockDrop = { id: `pitch:${e.id}:${zone}:${at}:in:${nb}`, priority: 2, hit: landed.rect, slot: landed.rect, item: dragged, place: { kind: "gap", edge: e.id, zone, at }, after: () => result };
      out.push({ lane: e.id, edge: e.id, axis, id: `${e.id}/${zone}/${n.before}|${n.next}@in:${nb}`, ...n, landing: landed.rect, layout, target, hit: landed.rect });
    };
    return ({ w, zones, atOf, spaceAt, before, after }) => {
      // A neighbor's zone is where it lies (`zoneIn`), not its stored `align`: one whose zone takes no item of its kind
      // lies in another.
      const zoneOf = (id: string): Zone => zoneIn(run.base, id);
      // The item at the start of the start-zone neighbor after the stretch.
      if (after && zones.includes("start") && zoneOf(after.id) === "start" && !state.items[after.id]?.fixed) {
        const x0 = lo(after.r, axis);
        emit("start", atOf("start"), Math.max(0, spaceAt("start", x0)), x0, after.id);
      }
      // The item at the end of the end-zone neighbor before it.
      if (before && zones.includes("end") && zoneOf(before.id) === "end" && !state.items[before.id]?.fixed) {
        const x0 = lo(before.r, axis) + len(before.r, axis) - w;
        emit("end", atOf("end"), Math.max(0, spaceAt("end", x0)), x0, before.id);
      }
    };
  });
  return out;
}
