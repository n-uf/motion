/**
 * The layout of a folding split tree: what folds, which side of each fold shows, and every rect, from one walk. Internal:
 * `layoutSplitTree` calls it when its options hold a `fold`.
 *
 * At each split, top-down, the walk weighs the ways to draw it with the count rule (src/tiling/fold-steps.ts): kept,
 * with each side laid out as its steps allow, or folded. It takes the way that keeps the most panes open on their fold
 * floors whichever side of every fold shows, and on a tie it stays open. Each side is then decided the same way in the
 * length counted for it. Once all is decided, the walk draws: a kept split from its ratio on the needs of the forms its
 * sides chose, as the split layout decides a split, so the boundary moves only as far as a side's need asks. Folded,
 * the side holding the first pane of the order stays open in the split's box less a spine and a gap, and the other side
 * becomes a spine on the edge where it sits. Nested folds on one edge share one rail.
 *
 * What folds depends on the tree, the area and the host's answers only: the order chooses which side of a fold shows,
 * and no ratio decides anything (a split is judged at the length its parent counted for it, not at the box a ratio
 * gave it).
 *
 * The plan (./plan) decides what folds, the drawing (./draw) lays it out, and both read the boxes of ./geometry.
 */
export { foldLayout } from "./draw";
export { NO_RAILS, type OpenRails } from "./geometry";
export { planFold, type Decided } from "./plan";
