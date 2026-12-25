/** The stored form and how a state is written to it, with the readings of a stored field both ways share. */
import { EPS, type Size } from "@n-uf/placement";
import { isSince } from "../helpers";
import { FLOAT_ANCHORS, RAIL_MODES, type DockItem, type DockState, type FloatAnchor, type FloatAnchorAt, type Orient, type RailMode, type Side } from "../model";

export interface StoredDockStateEdge {
  readonly id: string;
  readonly side: Side;
  readonly ring: number;
  readonly items: readonly string[];
  readonly size?: number;
  /** A dynamic column: read back from `base.columns[side]` even when `base` doesn't have it. */
  readonly column?: true;
  /** A dynamic side toolbar bar: read back from `base.sideBars[side]` even when `base` doesn't have it. */
  readonly sideBar?: true;
}

export interface StoredDockStateFloat {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly orient?: Orient;
  /** An anchor's name, or `{ at, dx?, dy? }`: an anchor with an offset in px. */
  readonly anchor?: FloatAnchorAt;
  /** When it was floated (`DockFloat.since`). */
  readonly since?: number;
  /** The hand left it over content (`DockFloat.stays`). */
  readonly stays?: true;
}

export interface StoredDockStateItem {
  readonly used: number;
  readonly kept?: true;
  readonly from?: number;
  readonly closed?: true;
  readonly align?: "center" | "end";
  /** `DockItem.space`, px. */
  readonly space?: number;
  /** `DockItem.lengths`: the length asked for, per axis. */
  readonly lengths?: { readonly column?: number; readonly row?: number };
  /** `DockItem.floatSizes`: its float size per orient. */
  readonly floatSizes?: { readonly row?: Size; readonly column?: Size };
}

export interface StoredDockState {
  readonly v: 1;
  readonly edges: readonly StoredDockStateEdge[];
  readonly floats: readonly StoredDockStateFloat[];
  readonly items: Readonly<Record<string, StoredDockStateItem>>;
  /** Per side, how its rails show their items (`DockState.railModes`), when the state sets one. */
  readonly railModes?: Readonly<Partial<Record<"left" | "right", RailMode>>>;
}

export const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export const isSize = (x: unknown): x is number => isNum(x) && x > 0;
export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isAnchor = (x: unknown): x is FloatAnchor => FLOAT_ANCHORS.includes(x as FloatAnchor);

/**
 * The float anchor in `v`, as plain data: a name, or `{ at, dx?, dy? }` with its finite offsets; undefined when there is
 * none or it can't be used. `drop` hears what is left out: `""` for the whole anchor (an unknown name, an offset with no
 * valid `at`), `":dx"` / `":dy"` for an offset that isn't a number, `":<field>"` for an unknown field.
 */
export function anchorOf(v: unknown, drop?: (what: string) => void): FloatAnchorAt | undefined {
  if (v === undefined) return undefined;
  if (isAnchor(v)) return v;
  if (!isObject(v) || !isAnchor(v.at)) {
    drop?.("");
    return undefined;
  }
  for (const k of Object.keys(v)) if (k !== "at" && k !== "dx" && k !== "dy") drop?.(`:${k}`);
  for (const k of ["dx", "dy"] as const) if (v[k] !== undefined && !isNum(v[k])) drop?.(`:${k}`);
  return { at: v.at, ...(isNum(v.dx) ? { dx: v.dx } : {}), ...(isNum(v.dy) ? { dy: v.dy } : {}) };
}
/** Records with no prototype, so an id such as `constructor` is only a key; `__proto__` is refused. */
const record = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;

/** The valid rail modes of `v` (left and right only), or null when it has none. */
export function railModesOf(v: unknown, drop?: (what: string) => void): Partial<Record<"left" | "right", RailMode>> | null {
  if (v === undefined) return null;
  if (!isObject(v)) {
    drop?.("railModes");
    return null;
  }
  const out: Partial<Record<"left" | "right", RailMode>> = {};
  for (const k of Object.keys(v)) {
    const m = v[k];
    if ((k === "left" || k === "right") && RAIL_MODES.includes(m as RailMode)) out[k] = m as RailMode;
    else drop?.(`railModes:${k}`);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** The usable `floatSizes` of `it`, as plain data; undefined when it has none. */
function floatSizesStored(it: DockItem): { row?: Size; column?: Size } | undefined {
  const out: { row?: Size; column?: Size } = {};
  for (const o of ["row", "column"] as const) {
    const s = it.floatSizes?.[o];
    if (s && isSize(s.width) && isSize(s.height)) out[o] = { width: s.width, height: s.height };
  }
  return out.row || out.column ? out : undefined;
}

/** The usable `lengths` of `it` (an axis that is a number over 0: a 0 is no length), as plain data; undefined when it has none. */
function lengthStored(it: DockItem): { column?: number; row?: number } | undefined {
  const out: { column?: number; row?: number } = {};
  for (const o of ["column", "row"] as const) {
    const v = it.lengths?.[o];
    if (isNum(v) && v > EPS) out[o] = v;
  }
  return out.column !== undefined || out.row !== undefined ? out : undefined;
}

export function storeDockState(state: DockState): StoredDockState {
  const items = record<StoredDockStateItem>();
  for (const [id, it] of Object.entries(state.items)) {
    if (id === "__proto__") continue;
    const sizes = floatSizesStored(it);
    const asked = lengthStored(it);
    items[id] = {
      used: isNum(it.used) ? it.used : 0,
      ...(it.kept ? { kept: true as const } : {}),
      ...(isNum(it.from) && it.from >= 1 ? { from: Math.floor(it.from) } : {}),
      ...(it.closed ? { closed: true as const } : {}),
      ...(it.align === "center" || it.align === "end" ? { align: it.align } : {}),
      ...(isNum(it.space) && it.space > 0 ? { space: it.space } : {}),
      ...(asked ? { lengths: asked } : {}),
      ...(sizes ? { floatSizes: sizes } : {}),
    };
  }
  const modes = railModesOf(state.railModes);
  return {
    v: 1,
    edges: state.edges.map((e) => ({
      id: e.id,
      side: e.side,
      ring: e.ring,
      items: [...e.items],
      ...(isNum(e.size) ? { size: e.size } : {}),
      ...(e.column === true ? { column: true as const } : e.sideBar === true ? { sideBar: true as const } : {}),
    })),
    floats: state.floats
      .filter((f) => isNum(f.rect.x) && isNum(f.rect.y) && isSize(f.rect.width) && isSize(f.rect.height))
      .map((f) => {
        const anchor = anchorOf(f.anchor);
        return { id: f.id, x: f.rect.x, y: f.rect.y, width: f.rect.width, height: f.rect.height, ...(f.orient ? { orient: f.orient } : {}), ...(anchor ? { anchor } : {}), ...(isSince(f.since) ? { since: f.since } : {}), ...(f.stays === true && !anchor ? { stays: true as const } : {}) };
      }),
    items,
    ...(modes ? { railModes: modes } : {}),
  };
}

