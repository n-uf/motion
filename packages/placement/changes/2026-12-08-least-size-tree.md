- **Changed: `LeastSize<K>` is `(pane, tree) => Size`.** `min` is asked for the tree being laid out (the split tree a
  layout, a change or an expand lays out, its root), each pane once per tree within one call. A pane is owed its least
  size in that tree, or its size before the change where that is smaller. A host whose least sizes do not depend on
  place keeps its `(pane) => Size` and ignores the argument; nothing breaks. `SplitOptions.min`, `DropOptions.min`,
  `TilingDragOptions.min` and `TilingChangeOptions.min` (so `tilingDrag`, `layOutChange` and `layOutExpand`) pass the
  tree. `DropFitsOptions.min` is `(pane) => Size`: `dropFits` lays out no tree, so the host answers for its own
  projection.
