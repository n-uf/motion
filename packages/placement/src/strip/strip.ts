/** The scrolling strip as a `PlacementSolver`: its layout, its places and what each commits. See ./index. */
import type { Rect } from "../geometry";
import { rectShape, type PlaceCandidates, type PlacementLayout, type PlacementSolver, type PlacementStack, type PlacementSubject, type PlaceTarget, type PlaceZone } from "../solver";
import type { Strip, StripColumn, StripOptions, StripPlace, StripRefusal } from "./types";

/** How much of a column's width each insert takes, at its left and its right edge: the middle is the rest. */
const INSERT_SHARE = 0.25;

const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);
const drawnIn = <K>(column: StripColumn<K>): K => column.active ?? column.panes[0]!;
const holding = <K>(strip: Strip<K>, pane: K): StripColumn<K> | undefined => strip.columns.find((column) => column.panes.includes(pane));
const keyOf = <K>(subject: PlacementSubject<K>): K => (subject.kind === "pane" ? subject.pane : subject.stack.active);

/** The column's box in the strip laid out from `area`'s left edge. */
function boxes<K>(strip: Strip<K>, area: Rect, gap: number): { readonly columns: ReadonlyMap<string, Rect>; readonly end: number } {
  const columns = new Map<string, Rect>();
  let x = area.x;
  let end = area.x;
  for (const { id, width } of strip.columns) {
    columns.set(id, { x, y: area.y, width: px(width), height: area.height });
    end = x + px(width);
    x = end + gap;
  }
  return { columns, end };
}

/** `column` without `pane`; the pane after it, else the one before, is drawn when it was the drawn one. Null when it was the last. */
function without<K>(column: StripColumn<K>, pane: K): StripColumn<K> | null {
  const at = column.panes.indexOf(pane);
  const panes = column.panes.filter((p) => p !== pane);
  if (panes.length === 0) return null;
  return { ...column, panes, active: drawnIn(column) === pane ? (panes[at] ?? panes[at - 1]!) : drawnIn(column) };
}

/** `column` with `from` replaced by `to`, drawn if it was. */
const replaced = <K>(column: StripColumn<K>, from: K, to: K): StripColumn<K> => ({
  ...column,
  panes: column.panes.map((pane) => (pane === from ? to : pane)),
  active: drawnIn(column) === from ? to : drawnIn(column),
});

/**
 * The solver of a scrolling strip. The state is a `Strip`; its layout gives each column its own width from the area's left
 * edge on, and `content` where that runs past the area. The host scrolls: it says how far in `placementDrag`'s `scroll`,
 * and the drag reads the zones under the pointer there.
 *
 * Each column but the subject's own takes a drop on its left or right quarter (an insert beside it) and in its middle (a
 * swap; with `stacks`, a join in the middle's lower half). An insert next to the subject's old place gives the strip as it
 * was, so it reads as home like any place that changes nothing. A whole column keeps its width and its id wherever it
 * lands; a pane torn out of a stack gets a column of its own, or trades places with the pane it is dropped on.
 */
export function scrollingStrip<K>(options: StripOptions<K> = {}): PlacementSolver<Strip<K>, K, StripPlace, PlacementLayout<K>, StripRefusal> {
  const key = options.key ?? String;
  const gap = px(options.gap);
  const append = px(options.append);
  const { allows } = options;

  const solve = (strip: Strip<K>, area: Rect): PlacementLayout<K> => {
    const { columns, end } = boxes(strip, area, gap);
    const width = end - area.x + (append > 0 ? (strip.columns.length > 0 ? gap : 0) + append : 0);
    return {
      panes: new Map(strip.columns.map((column) => [drawnIn(column), columns.get(column.id)!])),
      ...(width > area.width ? { content: { ...area, width } } : {}),
    };
  };
  const stackOf = (strip: Strip<K>, pane: K): PlacementStack<K> | null => {
    const column = holding(strip, pane);
    return column && column.panes.length > 1 ? { id: column.id, members: column.panes, active: drawnIn(column) } : null;
  };

  const candidates: PlacementSolver<Strip<K>, K, StripPlace>["candidates"] = ({ lift, base, home, subject, area }, basis): PlaceCandidates<K, StripPlace> => {
    const { state } = basis === "lift" ? lift : base;
    const { columns, end } = boxes(state, area, gap);
    const targets: PlaceTarget<K>[] = [];
    const zones: PlaceZone<StripPlace>[] = [];
    for (const column of state.columns) {
      const { id } = column;
      const rect = columns.get(id)!;
      const kept = base.state.columns.find((c) => c.id === id);
      // The subject's own column, where the release takes it whole: that is home.
      if (!kept || rect.width === 0 || (basis === "lift" && home && column.panes.includes(keyOf(subject)))) continue;
      const target = `column:${id}`;
      targets.push({ id: target, priority: 2, hit: { ...rect }, pane: drawnIn(column), at: drawnIn(kept) });
      const side = rect.width * INSERT_SHARE;
      const middle: Rect = { ...rect, x: rect.x + side, width: rect.width - 2 * side };
      const upper: Rect = { ...middle, height: options.stacks ? middle.height / 2 : middle.height };
      const zone = (place: StripPlace, r: Rect): void => void zones.push({ place, shape: rectShape(r), layer: 1, target, group: target });
      zone({ kind: "insert", column: id, side: "left" }, { ...rect, width: side });
      zone({ kind: "swap", column: id }, upper);
      if (options.stacks) zone({ kind: "join", column: id }, { ...upper, y: upper.y + upper.height });
      zone({ kind: "insert", column: id, side: "right" }, { ...rect, x: rect.x + rect.width - side, width: side });
    }
    if (append > 0) {
      const x = state.columns.length > 0 ? end + gap : area.x;
      const hit: Rect = { ...area, x, width: Math.max(append, area.x + area.width - x) };
      targets.push({ id: "append", priority: 2, hit, pane: null, at: null });
      zones.push({ place: { kind: "append" }, shape: rectShape(hit), layer: 1, target: "append" });
    }
    return { targets, zones };
  };

  /** The strip with the subject at `place`, or why not. */
  const change = (lift: Strip<K>, base: Strip<K>, subject: PlacementSubject<K>, place: StripPlace): Strip<K> | StripRefusal => {
    const pane = keyOf(subject);
    const own = holding(lift, pane)!;
    const whole = subject.kind === "stack" || own.panes.length === 1;
    if (place.kind === "swap") {
      const partner = lift.columns.find((column) => column.id === place.column);
      if (!partner) return { code: "missing" };
      if (partner === own) return { code: "self" };
      if (whole) return { columns: lift.columns.map((column) => (column === own ? partner : column === partner ? own : column)) };
      const met = drawnIn(partner);
      return { columns: lift.columns.map((column) => (column === own ? replaced(column, pane, met) : column === partner ? replaced(column, met, pane) : column)) };
    }
    const fresh = (): string => {
      const ids = new Set(base.columns.map((column) => column.id));
      let id = `column:${key(pane)}`;
      for (let n = 2; ids.has(id); n++) id = `column:${key(pane)}:${n}`;
      return id;
    };
    const moving: StripColumn<K> = whole ? own : { id: fresh(), width: options.width?.(pane) ?? own.width, panes: [pane] };
    if (place.kind === "append") return { columns: [...base.columns, moving] };
    if (!base.columns.some((column) => column.id === place.column)) return { code: whole && own.id === place.column ? "self" : "missing" };
    return {
      columns: base.columns.flatMap((column) => {
        if (column.id !== place.column) return [column];
        if (place.kind === "join") return [{ ...column, panes: [...column.panes, ...moving.panes], active: drawnIn(moving) }];
        return place.side === "left" ? [moving, column] : [column, moving];
      }),
    };
  };

  return {
    solve,
    candidates,
    preview({ lift, base, subject, area }, place) {
      const state = change(lift.state, base.state, subject, place);
      if ("code" in state) return { ...lift, refusal: state, landing: null };
      if (allows && !allows(place, subject, lift.state)) return null;
      const layout = solve(state, area);
      return { state, layout, refusal: null, landing: layout.panes.get(drawnIn(holding(state, keyOf(subject))!)) ?? null };
    },
    release: (strip, subject) => {
      const own = holding(strip, keyOf(subject));
      return { columns: strip.columns.flatMap((column) => (column !== own ? [column] : subject.kind === "stack" ? [] : (without(column, subject.pane) ?? []))) };
    },
    subjects: (strip) =>
      strip.columns.flatMap(({ panes }): PlacementSubject<K>[] => {
        const stack = stackOf(strip, panes[0]!);
        return [...(stack ? [{ kind: "stack", stack } as const] : []), ...panes.map((pane) => ({ kind: "pane", pane }) as const)];
      }),
    placeKey: (place) => (place.kind === "append" ? "append" : place.kind === "insert" ? `insert:${place.side}:${place.column}` : `${place.kind}:${place.column}`),
    arrangement: (strip) => JSON.stringify(strip.columns.map((column) => column.panes.map(key))),
    stackOf,
    withholds: allows !== undefined,
  };
}
