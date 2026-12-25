/** A stored state read back over the host's base state: leniently, saying what it left out and what it migrated. */
import { EPS, rect, type Size } from "@n-uf/placement";
import { clampFloat, closeRings, drawnFloatSize, prune, setSide } from "../changes";
import { axisOf, columnFromTemplate, isSideColumn, isSince, sideBarFromTemplate } from "../helpers";
import { checkEdgeIds, isReservedEdgeId } from "../ids";
import { SIDES, type DockEdge, type DockFloat, type DockItem, type DockState, type Side } from "../model";
import { migrateFloatSizes, oldFloatSize } from "./migrate";
import { anchorOf, isNum, isObject, isSize, railModesOf } from "./write";

export interface DockStateRead {
  readonly state: DockState;
  /** What was left out, as listed in the module's docs. */
  readonly dropped: readonly string[];
  /**
   * What an older store's fields were rewritten to today's shape for, as listed in the module's docs (`item:<id>:floatSize`);
   * empty when the store is of today's shape. Store the state again to keep it.
   */
  readonly migrated: readonly string[];
  /** Set when nothing could be read: `state` is `base`. */
  readonly error?: string;
}

export function readDockState(data: unknown, base: DockState): DockStateRead {
  checkEdgeIds(base);
  try {
    return read(data, base);
  } catch (e) {
    return { state: base, dropped: [], migrated: [], error: `unreadable: ${e instanceof Error ? e.message : typeof e}` };
  }
}

const words = (v: unknown): string => (typeof v === "number" ? String(v) : typeof v === "string" ? JSON.stringify(v.length > 24 ? `${v.slice(0, 24)}…` : v) : typeof v);

/**
 * The fixed items of `baseIds` that `stored` lacks, put back at their places: leading ones from the start, trailing ones
 * at the end. Fixed items the store has keep the place it gives them, so a stored order round-trips exactly.
 */
function withFixed(baseIds: readonly string[], stored: readonly string[], isFixed: (id: string) => boolean): string[] {
  const out = [...stored];
  const missing = (id: string): boolean => isFixed(id) && !stored.includes(id);
  let tail = baseIds.length;
  while (tail > 0 && isFixed(baseIds[tail - 1]!)) tail--;
  baseIds.forEach((id, i) => {
    if (missing(id) && i < tail) out.splice(Math.min(i, out.length), 0, id);
  });
  return [...out, ...baseIds.slice(tail).filter(missing)];
}

function read(data: unknown, base: DockState): DockStateRead {
  if (!isObject(data)) return { state: base, dropped: [], migrated: [], error: "not an object" };
  if (data.v !== 1) return { state: base, dropped: [], migrated: [], error: `unknown version ${words(data.v)} (this reads version 1)` };
  const dropped: string[] = [];
  const drop = (what: string): void => {
    if (!dropped.includes(what)) dropped.push(what);
  };
  for (const k of Object.keys(data)) if (!["v", "edges", "floats", "items", "railModes"].includes(k)) drop(k);
  // The rail modes: the store's per side, over `base`'s.
  const storedModes = railModesOf(data.railModes, drop);
  const railModes = storedModes ? { ...base.railModes, ...storedModes } : base.railModes;
  const known = (id: unknown): id is string => typeof id === "string" && id !== "__proto__" && Object.hasOwn(base.items, id);
  const isFixed = (id: string): boolean => known(id) && base.items[id]!.fixed === true;

  // The items' states.
  const items: Record<string, DockItem> = { ...base.items };
  // The items whose store has the old single `floatSize`, with it: migrated once the floats are read (below).
  const oldSizes = new Map<string, Size>();
  if (data.items !== undefined && !isObject(data.items)) drop("items");
  else if (isObject(data.items)) {
    for (const id of Object.keys(data.items)) {
      const s = data.items[id];
      if (!known(id) || !isObject(s)) {
        drop(`item:${id}`);
        continue;
      }
      const b = base.items[id]!;
      const { kept: _k, from: _f, closed: _c, align: _a, space: _sp, lengths: _len, floatSizes: _ss, ...plain } = b;
      let it: DockItem = { ...plain, used: b.used };
      for (const k of Object.keys(s)) if (!["used", "kept", "from", "closed", "align", "space", "lengths", "floatSize", "floatSizes"].includes(k)) drop(`item:${id}:${k}`);
      if (isNum(s.used)) it = { ...it, used: s.used };
      else if (s.used !== undefined) drop(`item:${id}:used`);
      if (s.kept === true) it = { ...it, kept: true };
      else if (s.kept !== undefined && s.kept !== false) drop(`item:${id}:kept`);
      // A fixed item keeps `base`'s fold, but on an edge that lets the user fold it (`DockEdge.foldable`).
      const byHand = !b.fixed || base.edges.some((e) => e.foldable === true && e.items.includes(id));
      if (isNum(s.from) && Number.isInteger(s.from) && s.from >= 1 && byHand) it = { ...it, from: s.from };
      else if (s.from !== undefined) drop(`item:${id}:from`);
      if (!byHand && b.from !== undefined) it = { ...it, from: b.from };
      if (s.closed === true && !b.fixed) it = { ...it, closed: true };
      else if (s.closed !== undefined && s.closed !== false) drop(`item:${id}:closed`);
      if (s.align === "center" || s.align === "end") it = { ...it, align: s.align };
      else if (s.align !== undefined && s.align !== "start") drop(`item:${id}:align`);
      if (b.fixed && b.align) it = { ...it, align: b.align };
      if (isNum(s.space) && s.space > 0 && !b.fixed) it = { ...it, space: s.space };
      else if (s.space !== undefined) drop(`item:${id}:space`);
      if (isObject(s.lengths)) {
        const asked: { column?: number; row?: number } = {};
        for (const k of Object.keys(s.lengths)) {
          const v = s.lengths[k];
          if ((k === "column" || k === "row") && isNum(v) && v > EPS) asked[k] = v;
          else drop(`item:${id}:lengths:${k}`);
        }
        if (asked.column !== undefined || asked.row !== undefined) it = { ...it, lengths: asked };
      } else if (s.lengths !== undefined) drop(`item:${id}:lengths`);
      const old = oldFloatSize(s);
      if (old) oldSizes.set(id, old);
      else if (old === null) drop(`item:${id}:floatSize`);
      const sizes = s.floatSizes;
      if (isObject(sizes)) {
        const own: { row?: Size; column?: Size } = {};
        for (const k of Object.keys(sizes)) {
          const v = sizes[k];
          if ((k === "row" || k === "column") && isObject(v) && isSize(v.width) && isSize(v.height)) own[k] = { width: v.width, height: v.height };
          else drop(`item:${id}:floatSizes:${k}`);
        }
        if (own.row || own.column) it = { ...it, floatSizes: own };
      } else if (sizes !== undefined) drop(`item:${id}:floatSizes`);
      items[id] = it;
    }
  }

  // Where they are: stored edges by id, then stored floats.
  const placed = new Set<string>();
  const order = new Map<string, string[]>();
  const sizes = new Map<string, number | undefined>();
  const made: DockEdge[] = [];
  const rings = new Map<string, number>();
  const storedRings = new Map<string, number>();
  const storedIndex = new Map<string, number>();
  const moves = new Map<string, Side>();
  const anchorMoves = new Map<string, Side>();
  const anchorSizes = new Map<string, number>();
  if (data.edges !== undefined && !Array.isArray(data.edges)) drop("edges");
  const rawEdges = Array.isArray(data.edges) ? (data.edges as unknown[]) : [];
  for (let rawIdx = 0; rawIdx < rawEdges.length; rawIdx++) {
    const e = rawEdges[rawIdx];
    if (!isObject(e) || typeof e.id !== "string") {
      drop("an edge with no id");
      continue;
    }
    if (e.sideBar !== undefined && e.sideBar !== true && e.sideBar !== false) drop(`edge:${e.id}:sideBar`);
    if (e.column === true && e.sideBar === true) {
      drop(`edge:${e.id}`);
      continue;
    }
    let edge = base.edges.find((x) => x.id === e.id) ?? made.find((x) => x.id === e.id);
    // An anchor (a fixed item) listed in an entry other than its own edge's: the entry says where and how big the
    // anchor's edge is (a store that kept the anchor inside a side edge). Its own static edge goes to that side and
    // takes that size; the anchor stays in it. An anchor's edge takes nothing (`accepts: []`); a fixed item of an edge
    // that takes items (a title in its title bar) listed elsewhere is dropped, as before.
    const listed = Array.isArray(e.items) ? (e.items as unknown[]) : [];
    const anchorEdges = base.edges.filter((b) => b.column !== true && b.sideBar !== true && b.accepts.length === 0 && b.id !== edge?.id && b.items.some((id) => isFixed(id) && listed.includes(id)));
    for (const b of anchorEdges) {
      const side = SIDES.includes(e.side as Side) ? (e.side as Side) : edge?.side;
      if (side && side !== b.side && axisOf(side) === axisOf(b.side)) anchorMoves.set(b.id, side);
      if (isNum(e.size)) anchorSizes.set(b.id, e.size);
    }
    const describesAnchor = anchorEdges.length > 0;
    if (!edge && describesAnchor) continue;
    // A stored dynamic side bar colliding with a static edge in `base` is dropped cleanly.
    if (edge && e.sideBar === true && edge.sideBar !== true) {
      drop(`edge:${e.id}`);
      continue;
    }
    // A stored column under a virtual edge's id (`column:<side>`, `rail:<side>`, `sideBar:<side>`) is dropped, never made.
    if (!edge && e.column === true && (e.side === "left" || e.side === "right") && base.columns?.[e.side] && !isReservedEdgeId(e.id)) {
      // A column the user made: from its side's template.
      edge = columnFromTemplate(base.columns[e.side]!, e.id, e.side, isNum(e.ring) ? e.ring : Infinity, []);
      made.push(edge);
    }
    if (!edge && e.sideBar === true && (e.side === "left" || e.side === "right") && base.sideBars?.[e.side] && !isReservedEdgeId(e.id)) {
      edge = sideBarFromTemplate(base.sideBars[e.side]!, e.id, e.side, isNum(e.ring) ? e.ring : Infinity, []);
      made.push(edge);
    }
    if (!edge || order.has(edge.id)) {
      drop(`edge:${e.id}`);
      continue;
    }
    if ((edge.column === true || edge.sideBar === true) && isNum(e.ring)) rings.set(edge.id, e.ring);
    if (isNum(e.ring) && e.ring >= 0) {
      storedRings.set(edge.id, e.ring);
      storedIndex.set(edge.id, rawIdx);
    }
    // `hidden` and `showIn` are the host's view state, from `base`: a stored one is ignored.
    if (e.hidden !== undefined) drop(`edge:${edge.id}:hidden`);
    if (e.showIn !== undefined) drop(`edge:${edge.id}:showIn`);
    if (e.side !== undefined && !SIDES.includes(e.side as Side)) drop(`edge:${e.id}:side`);
    else if (!describesAnchor && edge.column !== true && edge.sideBar !== true && typeof e.side === "string" && e.side !== edge.side && axisOf(e.side as Side) === axisOf(edge.side)) moves.set(edge.id, e.side as Side);
    const ids: string[] = [];
    for (const id of Array.isArray(e.items) ? (e.items as unknown[]) : []) {
      if (!known(id) || placed.has(id)) drop(`edge:${edge.id}:${String(id)}`);
      // A fixed item stays in the edge `base` has it in, at the place the store gives it there; elsewhere it is dropped.
      else if (isFixed(id)) {
        if (edge.items.includes(id) && base.edges.some((x) => x.id === edge.id)) {
          ids.push(id);
          placed.add(id);
        } else if (!anchorEdges.some((b) => b.items.includes(id))) drop(`edge:${edge.id}:${id}`);
      }
      else if (!edge.accepts.includes(items[id]!.kind)) drop(`edge:${edge.id}:${id}`);
      else {
        ids.push(id);
        placed.add(id);
      }
    }
    order.set(edge.id, ids);
    // The size of an entry that describes an anchor is the anchor's edge's.
    if (describesAnchor) {
      if (!sizes.has(edge.id)) sizes.set(edge.id, edge.size);
    } else if (isNum(e.size)) sizes.set(edge.id, e.size);
    else if (e.size !== undefined) drop(`edge:${edge.id}:size`);
    else sizes.set(edge.id, undefined);
  }
  for (const [id, side] of anchorMoves) moves.set(id, side);
  for (const [id, size] of anchorSizes) sizes.set(id, size);
  const floats: DockFloat[] = [];
  if (data.floats !== undefined && !Array.isArray(data.floats)) drop("floats");
  for (const f of Array.isArray(data.floats) ? (data.floats as unknown[]) : []) {
    if (!isObject(f) || typeof f.id !== "string") {
      drop("a float with no id");
      continue;
    }
    const id = f.id;
    if (!known(id) || placed.has(id) || isFixed(id) || !base.floatKinds.includes(items[id]!.kind) || !isNum(f.x) || !isNum(f.y) || !isSize(f.width) || !isSize(f.height)) {
      drop(`float:${id}`);
      continue;
    }
    for (const k of Object.keys(f)) if (k === "pinned") drop(`pinned:${id}`);
    else if (!["id", "x", "y", "width", "height", "orient", "anchor", "since", "stays"].includes(k)) drop(`float:${id}:${k}`);
    const o = f.orient === "row" || f.orient === "column" ? f.orient : undefined;
    if (f.orient !== undefined && !o) drop(`float:${id}:orient`);
    const a = anchorOf(f.anchor, (what) => drop(`float:${id}:anchor${what}`));
    const since = isSince(f.since) ? f.since : undefined;
    if (f.since !== undefined && since === undefined) drop(`float:${id}:since`);
    const stays = f.stays === true && !a;
    if (f.stays !== undefined && !stays) drop(`float:${id}:stays`);
    placed.add(id);
    // Clamped by what solve draws (a folded float's bar), never cut: a reload lands where solve put it.
    const r = rect(f.x, f.y, f.width, f.height);
    const drawn = drawnFloatSize(items[id]!, { rect: r, ...(o ? { orient: o } : {}) });
    floats.push({ id, rect: clampFloat(r, base.stage, drawn), ...(o ? { orient: o } : {}), ...(a ? { anchor: a } : {}), ...(since !== undefined ? { since } : {}), ...(stays ? { stays: true as const } : {}) });
  }

  // On any left/right side carrying a dynamic side bar, preserve stored interleaving for static side columns staying on
  // their `base` side (clamped so static-to-static `base` order never changes).
  const allEdges = [...base.edges, ...made];
  for (const side of ["left", "right"] as const) {
    if (!allEdges.some((e) => e.side === side && e.sideBar === true)) continue;
    const statics = base.edges
      .filter((e) => e.side === side && e.column !== true && e.sideBar !== true && !moves.has(e.id))
      .sort((a, b) => a.ring - b.ring || base.edges.indexOf(a) - base.edges.indexOf(b));
    let minRing = -Infinity;
    for (const s of statics) {
      if (!isSideColumn(base, s)) {
        minRing = Math.max(minRing, s.ring);
        continue;
      }
      const want = storedRings.get(s.id) ?? s.ring;
      const clamped = Math.max(minRing, want);
      rings.set(s.id, clamped);
      minRing = clamped;
    }
  }
  // Each base edge: its stored order exactly (fixed items where the store put them), its base items the store placed
  // nowhere before a stored trailing run of fixed items, and fixed items the store lacks at their base places.
  const edges: DockEdge[] = allEdges.map((edge) => {
    const stored = order.get(edge.id) ?? [];
    const rest = edge.items.filter((id) => !isFixed(id) && !placed.has(id));
    for (const id of rest) placed.add(id);
    let tail = stored.length;
    while (tail > 0 && isFixed(stored[tail - 1]!)) tail--;
    const listed = [...stored.slice(0, tail), ...rest, ...stored.slice(tail)];
    const items1 = withFixed(edge.items, listed, isFixed);
    const size = sizes.has(edge.id) ? sizes.get(edge.id) : edge.size;
    const { size: _s, ...plain } = edge;
    return { ...plain, ring: rings.get(edge.id) ?? edge.ring, items: items1, ...(size !== undefined ? { size } : {}) };
  });
  // Break ring ties on left/right using stored array index when interleaving dynamic edges with static side columns
  // (never reversing two static edges' `base` order).
  for (const side of ["left", "right"] as const) {
    if (!edges.some((e) => e.side === side && e.sideBar === true)) continue;
    const idx = edges.map((e, i) => ({ e, i })).filter((x) => x.e.side === side);
    const isDyn = (e: DockEdge): boolean => e.column === true || e.sideBar === true;
    idx.sort((a, b) => {
      if (a.e.ring !== b.e.ring) return a.e.ring - b.e.ring;
      if (isDyn(a.e) || isDyn(b.e)) {
        const ia = storedIndex.get(a.e.id);
        const ib = storedIndex.get(b.e.id);
        // Static non-column outer chrome stays ahead of dynamic edges on ring 0 ties.
        const aOuterStatic = !isDyn(a.e) && !isSideColumn(base, a.e);
        const bOuterStatic = !isDyn(b.e) && !isSideColumn(base, b.e);
        if (aOuterStatic !== bOuterStatic) return aOuterStatic ? -1 : 1;
        if (ia !== undefined && ib !== undefined && ia !== ib) return ia - ib;
      }
      return a.i - b.i;
    });
    idx.forEach((x, ring) => {
      if (x.e.ring !== ring) edges[x.i] = { ...x.e, ring };
    });
  }
  // Base floats the store placed nowhere keep their base place.
  for (const f of base.floats) if (!placed.has(f.id)) floats.push(f);
  const { migrated, dropped: unused } = migrateFloatSizes(items, floats, oldSizes);
  unused.forEach(drop);
  // Empty columns go; the sides' rings close up.
  let state = prune({ ...base, ...(railModes ? { railModes } : {}), items, edges: closeRings(edges, new Set(made.length > 0 || rings.size > 0 ? ["left", "right"] : [])), floats });
  for (const [id, side] of moves) state = setSide(state, id, side);
  return { state, dropped, migrated };
}
