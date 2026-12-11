/**
 * The filter a drop passes, and the context every generator shares: the state now and with the item lifted, how a drop
 * settles, when a drop puts the item back (home), and filter (ii), whether a drop's layout fits the window.
 */
import { EPS, overlaps, type Rect } from "@n-uf/placement";
import { formMain, formMenu, itemSteps } from "@n-uf/placement/stack";
import { aimSlack } from "../aim";
import { grabOf, liftOf, type Lift } from "../grab";
import { liftItem, prune } from "../changes";
import { axisOf, keepClearFor, formsOf, growsOnBar, isHandFolded, withoutBarGrowth, zoneOf } from "../helpers";
import { ZONES, type DockEdge, type DockState, type DockItem, type DockItemLayout, type DockLayout, type SolveOptions } from "../model";
import { layKeys, solve } from "../solve";
import { landedLayout, reservedRect, solveLanded } from "./edges";
import type { Ctx, DropResult, DockDropOptions } from "./model";

/**
 * Where things are, without ages or the ids of dynamic columns and dynamic side bars: two states with one key place
 * every item alike. An edge's items count by zone (start, center, end), in their order within it: the list's order
 * across zones places nothing.
 */
function placeKey(s: DockState, id: string): string {
  const it = Object.hasOwn(s.items, id) ? s.items[id] : undefined;
  const byZone = (items: readonly string[]): string[] => ZONES.flatMap((z) => items.filter((x) => zoneOf(s.items[x]) === z));
  return JSON.stringify({
    edges: s.edges.map((e) => JSON.stringify([e.side, e.ring, e.column === true ? "c" : e.sideBar === true ? "b" : e.id, e.column === true || e.sideBar === true, byZone(e.items), e.size ?? null])).sort(),
    floats: s.floats.map((f) => [f.id, f.rect, f.anchor ?? null, f.orient ?? null]),
    folded: isHandFolded(s, id),
    align: it?.align ?? "start",
  });
}

/**
 * Filter (ii), fit, read against `base` (the layout with the dragged item lifted). A drop never makes an edge lack more
 * length than it did: on every edge, and on each side's rail (its `stack`'s notes), the `overflow` note's `over` after
 * the drop is at most what it was in `base` (an edge that fits counts 0, so a drop that makes it overflow is refused). It may not add a `too-wide` note, change a
 * fixed item's form (unless it is `stepping`), or draw a fixed item shorter than its floor: the shorter of its least
 * (for one that grows and takes no steps, a title, its natural length: for target room its `grows` caps there, so a drop
 * beside it lands as beside a fixed item of that length) and its length in `base`. So a drop never shortens a fixed item
 * that already lies under that (an edge that overflows draws its fixed items squeezed, under their least; a crowded
 * title bar draws its title under its natural length), and a drop elsewhere in the window, which leaves it as it was, is
 * not refused for it. Nor may it lie over chrome or a drawn fixed item's reserved rect. Each edge adds where a drop on
 * it lands (`lands`).
 */
export function soundness(state: DockState, base: DockLayout, dragged: string): (after: DockLayout) => boolean {
  const tooWide = (n: DockLayout["notes"][number]): string | null => ("edge" in n && n.code === "too-wide" ? `${n.edge}:${"id" in n ? n.id : ""}` : null);
  const hadWide = new Set(base.notes.map(tooWide).filter((k): k is string => k !== null));
  const overOf = (l: DockLayout): Map<string, number> => {
    const m = new Map<string, number>();
    for (const n of l.notes) if ("edge" in n && n.code === "overflow") m.set(n.edge, (m.get(n.edge) ?? 0) + n.over);
    // A side's rail counts as an edge of its own: its stack's overflow (a rail too short for its » entry).
    for (const side of ["left", "right"] as const) for (const n of l.rails[side]?.stack.notes ?? []) if (n.code === "overflow") m.set(`rail:${side}`, (m.get(`rail:${side}`) ?? 0) + n.over);
    return m;
  };
  const overBefore = overOf(base);
  // The state's fixed keep-clear rects (no layout's anchored ones): once per drag.
  const chrome = keepClearFor(state, {}, "targets");
  return (after) => {
    if (after.notes.some((n) => { const k = tooWide(n); return k !== null && !hadWide.has(k); })) return false;
    for (const [edge, over] of overOf(after)) if (over > (overBefore.get(edge) ?? 0) + EPS) return false;
    for (const [id, b] of Object.entries(base.items)) {
      if (!b.fixed) continue;
      const a = after.items[id];
      const e = a?.edge ? after.edges[a.edge] : undefined;
      if (!a || !e) return false;
      // A fixed item that takes steps (`stepping`) may step for a drop, into the » too; in a drawn form it keeps its least.
      const steps = itemSteps(state.items[id]!);
      if (!steps && (a.form !== b.form || a.formKind !== b.formKind)) return false;
      if (a.inMenu) continue;
      const f = formsOf(state.items[id]!, axisOf(e.side))[a.form];
      const len = axisOf(e.side) === "column" ? a.rect.height : a.rect.width;
      // The target room a fixed item takes: its least, or for one that grows and takes no steps (a title) its natural
      // length. Its growth is spare room, not owned room: it yields that to a landing, never its natural length.
      const holds = !steps && f?.main.grows === true;
      // An item already under that floor in `base` (squeezed, or a title under its natural): the drop may not shorten it.
      const be = b.edge === a.edge && !b.inMenu ? base.edges[b.edge!] : undefined;
      const had = be ? (axisOf(be.side) === "column" ? b.rect.height : b.rect.width) : Infinity;
      if (f && len < Math.min(formMain(f, holds ? "natural" : "min", e.cross), had) - 0.5) return false;
    }
    const me = after.items[dragged];
    if (!me) return true;
    const fixedAfter = Object.entries(after.items).filter(([id, it]) => it.fixed && !(it.inMenu && itemSteps(state.items[id]!)) && id !== dragged).map(([id]) => reservedRect(state, after, id));
    // A drop's fit reads the keep-clear rects of its own layout (`after`): an anchored one lies where the drop puts it.
    // The fixed ones are the same in every layout: taken once, above.
    const onChrome = chrome.some((c) => overlaps(me.rect, c)) || (after.keepClear ?? []).some((c) => c.for !== "floats" && overlaps(me.rect, c.rect));
    return !onChrome && !fixedAfter.some((f) => overlaps(me.rect, f));
  };
}

/** The window as it lies with every movable grower on a bar at its natural length (`withoutBarGrowth`); `now` where none grows so. */
function roomOf(state: DockState, now: DockLayout, prev: SolveOptions): DockLayout {
  const plain = withoutBarGrowth(state);
  return plain === state ? now : solve(plain, prev);
}

/**
 * What the grab reads of a drag's lift, as every reader takes it (a drop's context, the lanes, a drop's `grab`): the item
 * as a drop counts it (held, a movable grower is its natural length: `landedLayout`) and the lift over `now`, the window
 * as seen. `own` is where the item lies (its home landing); the lift's `own`, the grab share's base, is the item as it is
 * held. A squeezed item (drawn shorter than its form's least, on an edge that doesn't fit) is held at the length it
 * lands at elsewhere (a movable grower on a bar its natural, any other its least), from where it starts: a lift reads
 * the form, never the squeezed drawing, and the press is clamped into it.
 */
export function liftIn(state: DockState, now: DockLayout, dragged: string, prev: SolveOptions): { own: DockItemLayout | undefined; lift: Lift } {
  const landed = landedLayout(state, now, dragged, prev);
  const own = landed.items[dragged];
  return { own, lift: liftOf(state, now, dragged, heldRect(state, landed, dragged)) };
}

/**
 * The rect `dragged` is held at: as `l` lays it, or, where it is squeezed there, as long as it lands elsewhere. An item in
 * any » (an edge's or a rail's) is held at the nearest form at or before its `form` that isn't a menu form, as long as
 * it lands elsewhere, as thick across as the » entry; one with no such form, at the entry's size.
 */
function heldRect(state: DockState, l: DockLayout, dragged: string): Rect | undefined {
  const laid = l.items[dragged];
  if (laid?.inMenu) return heldInMenu(state, l, dragged, laid);
  const edge = laid?.edge && !laid.inMenu && !laid.floating ? state.edges.find((x) => x.id === laid.edge) : undefined;
  const e = edge ? l.edges[edge.id] : undefined;
  const f = e ? formsOf(state.items[dragged]!, axisOf(e.side))[laid!.form] : undefined;
  if (!laid || !edge || !e || !f) return laid?.rect;
  const column = axisOf(e.side) === "column";
  const least = formMain(f, "min", e.cross);
  if ((column ? laid.rect.height : laid.rect.width) >= least - EPS) return laid.rect;
  const held = Math.max(least, growsOnBar(state, edge, dragged, laid.form) ? formMain(f, "natural", e.cross) : least);
  return column ? { ...laid.rect, height: held } : { ...laid.rect, width: held };
}

/** `heldRect` for an item in a » (`laid.inMenu`): its last drawn form's length, the entry's thickness. */
function heldInMenu(state: DockState, l: DockLayout, dragged: string, laid: DockItemLayout): Rect {
  const forms = formsOf(state.items[dragged]!, laid.axis);
  let j = Math.min(laid.form, forms.length - 1);
  while (j >= 0 && formMenu(forms[j]!)) j--;
  if (j < 0) return laid.rect;
  const edge = laid.edge ? state.edges.find((x) => x.id === laid.edge) : undefined;
  const cross = laid.rail ? (l.rails[laid.rail]?.rect.width ?? 0) : laid.edge ? (l.edges[laid.edge]?.cross ?? 0) : 0;
  const held = formMain(forms[j]!, !laid.rail && edge && growsOnBar(state, edge, dragged, j) ? "natural" : "min", cross);
  return laid.axis === "column" ? { ...laid.rect, height: held } : { ...laid.rect, width: held };
}

/**
 * A drag's context: null for an unknown, fixed or closed item (it has no targets). `others`: edges kept out of `state`
 * (its hidden ones) that a drop's new column must not repeat the ids of.
 */
export function context(state: DockState, dragged: string, options: DockDropOptions, others: readonly DockEdge[] = []): { c: Ctx; item: DockItem; prev: SolveOptions } | null {
  const item = Object.hasOwn(state.items, dragged) ? state.items[dragged] : undefined;
  if (!item || item.fixed || item.closed) return null;
  const prev = { ...(options.previous ? { previous: options.previous } : {}), ...(options.fresh ? { fresh: options.fresh } : {}) };
  // A movable grower is drawn at its natural length in a drop's layout (`landedLayout`): it grows once placed.
  const settle = (s: DockState): DropResult => ({ state: s, layout: solveLanded(s, dragged, prev) });
  const now = solve(state, prev);
  const rest = liftItem(state, dragged);
  const base = solve(rest, prev);
  // Every drop prunes the dynamic columns left empty: the place the item is in now counts without them too.
  const here = placeKey(prune(state), dragged);
  const { own, lift } = liftIn(state, now, dragged, prev);
  const c: Ctx = {
    state,
    others,
    rest,
    now,
    room: roomOf(state, now, prev),
    prev,
    base,
    dragged,
    kind: item.kind,
    reach: Math.max(0, Number.isFinite(options.endReach) ? options.endReach! : 0),
    settle,
    isHome: (r) => placeKey(r.state, dragged) === here,
    sound: soundness(state, base, dragged),
    lay: layKeys(state),
    lift,
    grab: grabOf(lift, options.grab, options.onGrabNote),
    ...(own ? { own } : {}),
    slack: aimSlack(options.pitch),
    slideRanges: new Map(),
  };
  return { c, item, prev };
}
