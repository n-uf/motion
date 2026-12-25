/** The pure step of a `resize` gesture. */
import { resizeEdge, type DockLayout, type DockState } from "../index";
import type { Gesture } from "./types";

/**
 * A `resize` gesture as a pure step, for any host: the state after it, and the loaded state (`start`, what `"dock"` puts
 * items back to) after it too. With `edge`, the user's size across that edge; with `item`, that item's largest form along
 * the axis it lies along in `layout` grew by `size` px (in both states: it was measured again); with neither, the window
 * is now `point.x` by `point.y`. Throws when the gesture names nothing that exists.
 */
export function resizeStep(state: DockState, start: DockState, layout: DockLayout, g: Gesture): { readonly state: DockState; readonly start: DockState } {
  if (g.edge !== undefined) {
    if (g.size === undefined) throw new Error("a resize of an edge needs a size");
    if (!state.edges.some((e) => e.id === g.edge)) throw new Error(`no edge ${g.edge}`);
    return { state: resizeEdge(state, g.edge, g.size), start };
  }
  if (g.item !== undefined) {
    if (g.size === undefined) throw new Error("a resize of an item needs a size");
    const id = g.item;
    const d = g.size;
    if (!Object.hasOwn(state.items, id)) throw new Error(`no item ${id}`);
    const edge = layout.items[id]?.edge;
    const side = edge ? layout.edges[edge]?.side : undefined;
    const axis = side === "top" || side === "bottom" ? "row" : "column";
    const grown = (s: DockState): DockState => {
      const it = Object.hasOwn(s.items, id) ? s.items[id] : undefined;
      const forms = it?.forms[axis];
      if (!it || !forms || forms.length === 0) return s;
      const f0 = forms[0]!;
      const f = { ...f0, main: { ...f0.main, min: Math.max(0, f0.main.min + d), natural: Math.max(0, f0.main.natural + d) } };
      return { ...s, items: { ...s.items, [id]: { ...it, forms: { ...it.forms, [axis]: [f, ...forms.slice(1)] } } } };
    };
    return { state: grown(state), start: grown(start) };
  }
  if (g.point) {
    const stage = { x: 0, y: 0, width: g.point.x, height: g.point.y };
    return { state: { ...state, stage }, start: { ...start, stage } };
  }
  throw new Error("a resize needs an edge, an item or a point (the window's size)");
}
