- **Changed:** `tilingDrag` takes a `fold` key; in 26.12.7 it threw on one. `layoutSplit`, `splitNeed`,
  `canDropOnPane`, `canSplitPane`, `dropFits`, `tilingConformance` and `tilingHitConformance` still throw when their
  options hold a `fold` key ("use layoutSplitTree").
- **Added:** the drag over a folding split tree. `tilingDrag(tree, subject, { ...options, fold })` lays the lift, the
  base and every `after` out with `layoutSplitTree` and the fold, each with its own order: the lift with `fold.order`
  (the host's), the base with the panes open at the lift first (a tab torn out of a stack leaves its stack mates in
  its place), a change with the subject first, then those. For
  consumers: pass the `fold` you draw with, draw what the drag gives, and when a release commits `after.tree`, store
  `after.order` with it in the same step, so the next frame draws the layout the preview showed. A pane the base folds
  is refused `folded`; a pane open at the lift that the base folds keeps its target on the lift basis with every place
  refused. Under a fold there is no room rule (`room-along`, `room-across`): an accepted place lands the subject open
  and at least `min`, and the pane it was dropped on may fold. A subject folded at the lift (a pane carried in) has its
  spine segment as its lift rect and no `home`. `dropFits` takes `folded`, the panes a folding layout folds (an `at`
  among them is not judged); `canSplitPane` and `dropFits` read no fold (under a fold the drag has no room rule).
  Without `fold`, the drag gives what it gave.
- **Added:** `TilingLaidOut.order`, `.spines` and `.folds`, `TilingAfter.opened` and `.closed` (the panes a change
  opens and folds against the lift), `DropFitsOptions.folded`; `TilingDragOptions` takes `fold`
  (`FoldingSplitOptions`). All empty or absent without a fold.
- **Changed (breaking, types):** `TilingRefusal` has a new code, `folded`, so an exhaustive `switch` over refusal codes
  stops compiling until it handles it, whether or not the host passes a fold. `TilingLaidOut` and `TilingAfter` have
  new required fields (`order`, `spines`, `folds`; `opened`, `closed`), so code that builds one itself (a test double)
  must add them: `order: [], spines: new Map(), folds: []`, `opened: [], closed: []`.
