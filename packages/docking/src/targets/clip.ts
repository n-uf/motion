/**
 * Clipping in precedence order (`clipTiles`): each tile clear of the tiles before it, of what outranks its edge, of the
 * fixed items that don't grow and of the chrome.
 */
import { EPS, area, rect, subtract, type Rect } from "@n-uf/placement";
import { roomReason } from "./edges";
import { EDGE_KINDS } from "./kinds";
import type { EdgeSpec, Tile } from "./model";
import type { Ownership } from "./ownership";

const clip = (r: Rect, cuts: readonly Rect[]): Rect[] => cuts.reduce<Rect[]>((ps, cut) => ps.flatMap((p) => subtract(p, cut)), [r]);
/** Every rect a placed tile covers: its pieces, else its hit. */
const coverOf = (t: Tile): readonly Rect[] => t.hits ?? [t.hit];
const largest = (ps: readonly Rect[]): Rect => ps.reduce((a, p) => (area(p) > area(a) ? p : a));
/** `t` with these pieces: `hit` the largest, `hits` all of them when there is more than one. */
const withPieces = (t: Tile, ps: readonly Rect[]): Tile => {
  const { hits: _h, ...rest } = t;
  return { ...rest, hit: largest(ps), ...(ps.length > 1 ? { hits: ps } : {}) };
};

/** An overreach tile `t` placed: joined to its owned part where it meets that part whole, or standing in for it. */
function placeReach(t: Tile, pieces: readonly Rect[], placed: Tile[], landed: ReadonlyMap<Tile, number[]>, gone: Set<Tile>): void {
  const of = t.of!;
  const at = landed.get(of) ?? [];
  if (at.length === 0 && gone.has(of)) {
    // Its owned part went whole: the overreach stands in for it, the piece on its line (else its largest).
    const line = t.vertical ? of.keep!.y : of.keep!.x;
    const whole = pieces.filter((p) => p.width >= 1 && p.height >= 1);
    const on = whole.filter((p) => (t.vertical ? p.y <= line + EPS && line <= p.y + p.height + EPS : p.x <= line + EPS && line <= p.x + p.width + EPS));
    const kept = (on.length > 0 ? on : whole).reduce<Rect | null>((a, p) => (!a || area(p) > area(a) ? p : a), null);
    if (kept) {
      placed.push({ ...of, hit: kept });
      gone.delete(of);
    }
    return;
  }
  for (const i of at) {
    // Joined to the first piece of the owned part it meets along that piece's whole length.
    const cover = coverOf(placed[i]!);
    for (let k = 0; k < cover.length; k++) {
      const h = cover[k]!;
      const joint = pieces.find((p) =>
        t.vertical
          ? p.y <= h.y + EPS && p.y + p.height >= h.y + h.height - EPS && (Math.abs(p.x - h.x - h.width) < EPS || Math.abs(p.x + p.width - h.x) < EPS)
          : p.x <= h.x + EPS && p.x + p.width >= h.x + h.width - EPS && (Math.abs(p.y - h.y - h.height) < EPS || Math.abs(p.y + p.height - h.y) < EPS),
      );
      if (!joint) continue;
      const merged = t.vertical
        ? rect(Math.min(h.x, joint.x), h.y, Math.max(h.x + h.width, joint.x + joint.width) - Math.min(h.x, joint.x), h.height)
        : rect(h.x, Math.min(h.y, joint.y), h.width, Math.max(h.y + h.height, joint.y + joint.height) - Math.min(h.y, joint.y));
      placed[i] = cover.length > 1 ? withPieces(placed[i]!, cover.map((r, j) => (j === k ? merged : r))) : { ...placed[i]!, hit: merged };
      return;
    }
  }
}

/** A refused tile, or the overreach of one. */
const isRefused = (t: Tile): boolean => t.kind === "refuse" || (t.kind === "reach" && t.of!.kind === "refuse");

/**
 * Filter (iii), clipping in precedence order: each tile clear of the ones before it, of the other edges' seen rects, of
 * the fixed items that don't grow and of the chrome. Returns the tiles placed;
 * slots whose every part went are added to `lost`.
 *
 * A slot the filter removed owns nothing against other edges: every surviving tile is placed first, in precedence
 * order, and the refused tiles (with their overreach and the clipped-off pieces of slots) then take what is left, in
 * the same order. Within its own edge a refusal keeps its tile: an edge's tiles never overlap each other.
 */
export function clipTiles(tiles: readonly Tile[], own: Ownership, chrome: readonly Rect[], lost: string[]): Tile[] {
  const { owners, taken, bodies, solid } = own;
  /** Every other edge's owned rects: what a refusal (which owns nothing) and an overreach yield to. */
  const bySpec = new Map<EdgeSpec | null, Rect[]>();
  const others = (t: Tile): Rect[] => {
    let rs = bySpec.get(t.spec);
    if (!rs) bySpec.set(t.spec, (rs = owners.filter((o) => o.spec !== t.spec).map((o) => o.rect)));
    return rs;
  };
  const besides = (t: Tile): readonly Rect[] => (t.spec ? own.drawnBesides(t.spec) : []);
  const bodiesOf = (t: Tile): Rect[] => (t.spec ? bodies(t.spec) : []);
  const placed: Tile[] = [];
  // A virtual edge's refused stretches (its refused slots, its slots' clipped-off pieces) come after every other tile:
  // they take only what no tile takes, never a real edge's room.
  const later: Tile[] = [];
  // A real edge's refused stretches, placed once every surviving tile is.
  const refused: Tile[] = tiles.filter(isRefused);
  // Where each owned part landed in `placed` (its overreach joins it there), and the slots whose owned part went whole.
  const landed = new Map<Tile, number[]>();
  const gone = new Set<Tile>();
  const place = (t: Tile): void => {
    // Home's tile is the item's own place: nothing clips it.
    if (t.order === 0) {
      placed.push(t);
      return;
    }
    // A wholly refused edge: its drawn rect less only what is placed (the targets, and refusals placed before it), one
    // refusal with every piece of 1 px and more each way (`hits`, `hit` the largest): a target in the middle of a bar
    // leaves the refusal on both sides of it.
    if (t.whole) {
      const pieces = clip(t.hit, placed.flatMap(coverOf)).filter((p) => p.width >= 1 && p.height >= 1);
      if (pieces.length > 0) placed.push(withPieces(t, pieces));
      return;
    }
    const data = EDGE_KINDS[t.edgeKind];
    if (data.virtual && t.kind === "refuse") {
      later.push(t);
      return;
    }
    if (t.kind === "reach") {
      // Overreach: what the virtual edges and every other edge's owned rect leave, joined to its owned part where it
      // meets that part along the part's whole length. The rest is nobody's (the float's).
      placeReach(t, clip(t.hit, [...placed.flatMap(coverOf), ...others(t), ...bodiesOf(t), ...solid, ...chrome]), placed, landed, gone);
      return;
    }
    // An owned part: clear of the tiles before it, of the owners that win over its edge, its panel bodies, solid items
    // and chrome. A virtual edge's tile: clear of the tiles before it and of every owner. A refusal owns nothing: it
    // yields to every other edge's owned rect too.
    const yields = t.kind === "refuse" ? besides(t) : [];
    // Panel bodies are no drop places: they cut slots' tiles, never refusals (an edge that takes nothing, a thumbnail
    // strip, refuses its whole seen rect).
    const cuts = [...placed.flatMap(coverOf), ...((t.spec && taken.get(t.spec)) ?? []), ...yields, ...(data.virtual || t.kind === "refuse" ? [] : bodiesOf(t)), ...solid, ...chrome];
    const pieces = clip(t.hit, cuts);
    if (pieces.length === 0) {
      if (t.kind !== "refuse") gone.add(t);
      return;
    }
    if (t.kind === "refuse") {
      landed.set(t, pieces.map((_, k) => placed.length + k));
      for (const p of pieces) placed.push({ ...t, hit: p });
      return;
    }
    // Clipping changes a slot's shape, never who owns the stretch: whatever is left of its tile stays the slot's, every
    // piece (`hits`, `hit` the largest), so clipping never leaves a hole the float fills nor a refusal in the slot's room.
    // No sliver, after ownership: a piece under 1 px either way is no part of a target (it is refused), and a slot left
    // with no other piece is no target. Under 1 px is no room (as in a zone's room), so the slot isn't lost: its line
    // lay where its neighbors left it no place.
    const solidPieces = pieces.filter((p) => p.width >= 1 && p.height >= 1);
    for (const p of pieces) if (!solidPieces.includes(p)) (data.virtual ? later : refused).push({ ...t, kind: "refuse", reason: t.spec ? roomReason(t.spec, t.zone) : "no-room", hit: p, keep: null });
    if (solidPieces.length === 0) return;
    landed.set(t, [placed.length]);
    placed.push(withPieces(t, solidPieces));
  };
  const byOrder = (a: Tile, b: Tile): number => a.order - b.order;
  for (const t of tiles.filter((x) => !isRefused(x)).sort(byOrder)) place(t);
  for (const t of refused.sort(byOrder)) place(t);
  // Home is never lost: its own rect carries it.
  for (const t of gone) if (t.kind !== "home") lost.push(t.id);
  for (const t of later) for (const p of clip(t.hit, [...placed.flatMap(coverOf), ...besides(t), ...solid, ...chrome])) placed.push({ ...t, hit: p });
  return placed;
}
