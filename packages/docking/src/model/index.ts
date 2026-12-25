/**
 * The state's shapes: one model of a whole window. A state is a stage (the window's inner rect), the edges along its
 * sides (bars and columns, each a stack of items), the items, the floats above the content, and the rects (`keepClear`) that
 * floats and drop zones keep clear of. `solve(state)` turns it into a `DockLayout`: every rect a host draws.
 *
 * Plain data in and out, nothing module-global: two windows on one page are two states. No words, no time, no DOM.
 * What the shapes tell on their own (an edge's axis, an item's zone and forms, how it floats) is in `../helpers`.
 */
export * from "./constants";
export * from "./edge";
export * from "./item";
export * from "./layout";
export * from "./state";
