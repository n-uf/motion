- **Changed:** `tilingDrag`, `tilingConformance` and `tilingHitConformance` take a `fold` key; in 26.12.7 they threw
  on one. `layoutSplit`, `splitNeed`, `canDropOnPane`, `canSplitPane` and `dropFits` still throw when their options
  hold a `fold` key ("use layoutSplitTree").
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
- **Added:** the hit over a folding split tree. Every point of a rail's box takes no place and holds nothing;
  `TilingHitRead.folded` and `hit.foldedAt(point)` (`TilingFolded`, `{ rail, pane }`) give the rail under the pointer
  and the pane painted there, null in a gap. `tilingConformance` and `tilingHitConformance` take a fold, with new
  properties `folded-refused`, `spine-no-place` and `named-case-refused`. For consumers: pass the same `fold` to the
  conformance runs as to the drag.
- **Added:** the strip option. `SplitFold.segmentFloor`, a spine segment's least length: the floor used is the smaller
  of it and the rail box's length, and on a rail whose shortest segment would fall under it every segment is that
  long, so the rail's content may run past its box; it moves nothing but segments. `SplitFoldGeometry.railContentLength`,
  the rail's content length. `paintedSpines(layout, railOffset?)` (with `RailOffset` and `FoldedLayout`), each segment
  as painted at the host's offsets, cut to its rail's box. `TilingDragOptions.railOffset`, the host's offset per rail,
  read by the hit at every read. For consumers: `spines` are content positions; where a rail's content runs past its
  box, draw `paintedSpines` and pass the same offsets to the drag.
- **Changed (breaking, types):** `SplitFoldGeometry` has a new required field, `railContentLength`, `TilingHitRead`
  a new required field, `folded`, and `TilingHit` a new method, `foldedAt(point)`, so code that builds one itself (a
  test double) must add them (`railContentLength`: the rail's length along its edge; `folded: null`;
  `foldedAt: () => null`). `TILING_PROPERTIES` and
  `TILING_HIT_PROPERTIES` have new names, so a host that keys a table by them sees the new rows.
