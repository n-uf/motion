/** Marks between lanes: each lane's clipped to its rect, the corners given to one lane, and the one rect subtraction for marks. */
import { EPS, rect, type Axis, type Rect } from "@n-uf/placement";
import { len, lo } from "../aim";
import { isSideBar } from "../helpers";
import type { DockLayout, DockState } from "../model";
import { along, overlaps } from "./base";
import type { DockLane, DockMark } from "./types";
import { drawnIn, drawnRect } from "./zones";

/**
 * A striped column edge's thickness, px: where an empty lane's band lies over items that move aside when it opens
 * (about 6 px drawn, 2 px clear of the window's edge).
 */
export const HATCH_EDGE = 8;

/**
 * The lane with its marks clipped to `r`, its rect in the layout they are drawn in, the pieces left empty dropped; a
 * line (a joint, kept whole or not at all) is kept only if it lies inside. The lane itself when nothing changes.
 */
function inLane(l: DockLane, r: Rect): DockLane {
  const marks = l.marks.flatMap((m): DockMark[] => {
    const x0 = Math.max(m.rect.x, r.x);
    const y0 = Math.max(m.rect.y, r.y);
    const x1 = Math.min(m.rect.x + m.rect.width, r.x + r.width);
    const y1 = Math.min(m.rect.y + m.rect.height, r.y + r.height);
    if (m.kind === "line") return x1 - x0 >= m.rect.width - EPS && y1 - y0 >= m.rect.height - EPS ? [m] : [];
    if (x1 - x0 <= EPS || y1 - y0 <= EPS) return [];
    return x1 - x0 >= m.rect.width - EPS && y1 - y0 >= m.rect.height - EPS ? [m] : [{ ...m, rect: rect(x0, y0, x1 - x0, y1 - y0) }];
  });
  return marks.length === l.marks.length && marks.every((m, i) => m === l.marks[i]) ? l : { ...l, marks };
}

/**
 * A lane's marks against the others in `drawn`, so no two lanes' guides overlap and each follows the layout:
 * - At a corner, a lane not drawn (an empty bar or rail, a virtual lane: only the band its drops would draw at) gives
 *   way to a drawn edge across it; between two not drawn, a bar owns the corner (as it does once drawn).
 * - A lane not drawn is drawn by `emptyLanes`: `"real"`, its boxes as they are, at the size it will take, over what
 *   moves aside (the page, a column's panels); `"edge"`, each box a thin striped strip (`HATCH_EDGE`) on its window
 *   side. Either way never over an item docked in a bar or a toolbar rail (it stays where it is): cut around it.
 * - Every mark first lies inside its lane's rect in the layout the marks are drawn in (`inLane`, `within`): a mark shows
 *   where a drop goes, and a drop is possible only where the lane takes the pointer. So the corner rules above compare
 *   lanes by what each really covers. As seen, that is the lane's rect. In a held frame every lane is drawn in the held
 *   spot's own layout, where the drop may move its edge (a rail starting higher once a bar is left empty, a column
 *   pushed aside by a rail that opens): every lane is clipped to its rect over the spot's layout (`laneRectOver` that
 *   layout, `within`); its hit `rect`, for the landing model, stays as seen.
 */
export function settle(
  lane: DockLane,
  drawn: DockLayout,
  state: DockState,
  dragged: string,
  all: readonly DockLane[],
  emptyLanes: "real" | "edge" = "real",
  within: Rect = lane.rect,
  heldEdge?: string,
): DockLane {
  const l = inLane(lane, within);
  const edgeOf = (id: string) => state.edges.find((e) => e.id === id);
  const isDrawn = (id: string): boolean => (id === l.id && heldEdge !== undefined && drawnIn(drawn, heldEdge)) || (!!edgeOf(id) && drawnIn(drawn, id));
  const across = (side: string | undefined): Axis => (side === "top" || side === "bottom" ? "x" : "y");
  const cuts: Rect[] = [];
  if (!isDrawn(l.id)) {
    for (const e of state.edges) {
      const de = e.id !== l.id && across(e.side) !== l.axis ? drawnRect(drawn, e.id) : undefined;
      if (de) cuts.push(de);
    }
    if (l.axis === "y") for (const o of all) if (o.id !== l.id && o.axis === "x" && !isDrawn(o.id)) cuts.push(o.rect);
  }
  const empty = !isDrawn(l.id);
  // What an empty lane's marks never cover: items docked in a bar or a toolbar rail (they don't move aside when it opens,
  // unlike the page or a column's panels).
  const barOrRail = (edge: string | undefined): boolean => {
    const e = edge ? edgeOf(edge) : undefined;
    return !!e && (e.side === "top" || e.side === "bottom" || !!e.compact || isSideBar(state, e));
  };
  const stays = empty
    ? Object.entries(drawn.items)
        .filter(([id, it]) => id !== dragged && it.edge !== l.id && barOrRail(it.edge) && !it.floating && !it.inMenu && it.rect.width > EPS && it.rect.height > EPS)
        .map(([, it]) => it.rect)
    : [];
  if (cuts.length === 0 && !(empty && (emptyLanes === "edge" || l.marks.some((m) => m.kind === "box" && stays.some((s) => overlaps(m.rect, s)))))) return l;
  const cut = (r: Rect, cs: readonly Rect[]): [number, number][] => piecesLess(r, l.axis, cs);
  const marks: DockMark[] = [];
  for (const m of l.marks) {
    const kept = cut(m.rect, m.kind === "box" ? [...cuts, ...stays] : cuts);
    if (m.kind === "line") {
      // A line is kept whole or not at all (it marks a joint).
      if (kept.length === 1 && Math.abs(kept[0]![1] - kept[0]![0] - len(m.rect, l.axis)) < EPS) marks.push(m);
      continue;
    }
    kept.forEach(([p, q], i) => {
      const piece = along(m.rect, l.axis, p, q);
      const id = i ? `${m.id}~c${i}` : m.id;
      // A lane drawn, or an empty one drawn at its real size: the box as it is (an empty lane's lies over what moves
      // aside: the page, a column).
      if (m.kind !== "box" || !empty || emptyLanes === "real") return void marks.push({ ...m, id, rect: piece });
      // `"edge"`: a thin striped strip (`HATCH_EDGE`) on the lane's window side, its own side where it has one (an edge's,
      // a virtual lane's `<kind>:<side>`), else the side nearer the stage's edge.
      const side = edgeOf(l.id)?.side ?? (/^(rail|column|sideBar):/.test(l.id) ? l.id.split(":")[1] : undefined);
      const st = state.stage;
      let r: Rect;
      if (l.axis === "y") {
        const outerRight = side === "right" ? true : side === "left" ? false : Math.abs(piece.x + piece.width - (st.x + st.width)) <= Math.abs(piece.x - st.x);
        const t = Math.min(HATCH_EDGE, piece.width);
        r = rect(outerRight ? piece.x + piece.width - t : piece.x, piece.y, t, piece.height);
      } else {
        const outerBottom = side === "bottom" ? true : side === "top" ? false : Math.abs(piece.y + piece.height - (st.y + st.height)) <= Math.abs(piece.y - st.y);
        const t = Math.min(HATCH_EDGE, piece.height);
        r = rect(piece.x, outerBottom ? piece.y + piece.height - t : piece.y, piece.width, t);
      }
      marks.push({ id: id.replace("/box/", "/hatch/"), kind: "hatch", rect: r });
    });
  }
  return { ...l, marks };
}

/**
 * `r`'s pieces along `axis` less `cs`: each one that crosses it (overlaps it across `axis`) takes its span along `axis`.
 * A line that lies along `axis` (zero thick across it: a column's own line beside a box) takes no room from `r`: it is a
 * place's edge, not room, and its span along `axis` is the whole lane, which would take the whole of `r`.
 */
function piecesLess(r: Rect, axis: Axis, cs: readonly Rect[]): [number, number][] {
  const span = (x: Rect): [number, number] => [lo(x, axis), lo(x, axis) + len(x, axis)];
  const crosses = (c: Rect): boolean =>
    axis === "x" ? c.y < r.y + r.height - EPS && r.y < c.y + c.height - EPS && c.height > EPS : c.x < r.x + r.width - EPS && r.x < c.x + c.width - EPS && c.width > EPS;
  let ps: [number, number][] = [span(r)];
  for (const c of cs) {
    if (!crosses(c)) continue;
    const [c0, c1] = span(c);
    ps = ps.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, c0)], [Math.max(p, c1), q]]).filter(([p, q]) => q - p > EPS);
  }
  return ps;
}

/**
 * The one rect subtraction for marks (internal to the package; the guides' and the sweep's too): marks less the rects
 * `cs` they overlap, along `axis`, a box or a hatch into its pieces (the first keeps its id, the others `<id><suffix><n>`).
 * Marks `cs` doesn't overlap stay as they are. Options:
 * - `suffix` (default `~c`, `settle`'s): the later pieces' id suffix;
 * - `minBox` (default 0): a box piece the cut leaves this long or shorter is dropped (before the pieces are numbered);
 * - `lines` (default `"whole"`): a line is kept whole or not at all (`"whole"`: dropped where any rect cuts it;
 *   `"covered"`: dropped only where the rects cover it).
 */
export function marksLess<M extends DockMark>(marks: readonly M[], axis: Axis, cs: readonly Rect[], options: { readonly suffix?: string; readonly minBox?: number; readonly lines?: "whole" | "covered" } = {}): M[] {
  const suffix = options.suffix ?? "~c";
  const minBox = options.minBox ?? 0;
  return marks.flatMap((m): M[] => {
    const over = cs.filter((c) => overlaps(m.rect, c));
    if (over.length === 0) return [m];
    const kept = piecesLess(m.rect, axis, over);
    if (m.kind === "line") return (options.lines === "covered" ? kept.length > 0 : kept.length === 1 && Math.abs(kept[0]![1] - kept[0]![0] - len(m.rect, axis)) < EPS) ? [m] : [];
    return kept.filter(([p, q]) => m.kind !== "box" || q - p > minBox).map(([p, q], i) => ({ ...m, id: i ? `${m.id}${suffix}${i}` : m.id, rect: along(m.rect, axis, p, q) }));
  });
}
