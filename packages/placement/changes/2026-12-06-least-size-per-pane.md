- **Changed (breaking): a least size per pane.** `min` on `tilingDrag` (`DropOptions`) and `dropFits`
  (`DropFitsOptions`) is now `min(pane): Size` (`LeastSize`), read in both dimensions for every pane, in place of one
  number for all. To keep the old behavior, pass `min: () => ({ width: n, height: n })`.
- **Changed (breaking): a drop breaks no pane, and the panes around give way.** A tiling drag judges every pane drawn
  open in the layout a change makes, not only the dragged pane and its target. A pane is owed its least size, or in a
  dimension its size at the lift where that is smaller, so a small window that already squeezes every pane refuses
  nothing that makes no pane smaller. Before refusing, the change is solved with what each pane is owed as its floor:
  the splits on the way up give way, a pinned pane does not, and the ratios of that solve are written into the tree
  the release commits. Where the ordinary layout already gives every pane its due, nothing is written and nothing
  moves. The refusal is `fit` with `{ pane, dimension, needs, gets }` (`TilingFit`), naming the dragged pane first,
  then the target, then the tree's order.
- Under `resizeFloor: "body"`, in a window too small for its panes' boxes, some swaps and joins that were accepted are now refused, naming the pane that would be squeezed.
- **Removed (breaking): the `room-along` and `room-across` refusals.** A drag no longer judges the room on the target's
  rect before the change: a drop onto a small pane is accepted where the panes around can give it room, and refused
  `fit` where they cannot.
- **Removed (breaking): `canDropOnPane`, `canSplitPane` and `SplitRoomOptions`.** They judged the room on the target's
  own rect, which a drag no longer does, and nothing outside this package called them. To judge a change, use
  `layOutChange` (or `tilingDrag`'s `after`); `dropFits` stays, the fit rule of two panes for a host's own projected
  layout.
- **Added: `layOutChange(tree, before, options, judged?)`**, the layout and verdict of any change to a tiling tree (a
  drop, opening a collapsed pane): the tree to commit, its layout, and `short`, the first pane left under what it is
  owed, or null. The drag's changes are this function, so a host's own change gets the same verdict.
- **Added (breaking for adapters): `TilingTree.ratios(tree, ratios)`**, which writes the ratios a change gave way to
  into the host's tree. `splitTreeOps` has it.
