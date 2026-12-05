- **Added:** a folding split tree. `layoutSplitTree(tree, area, { ...options, fold })` folds a split that cannot keep
  its panes on their fold floors: one side stays open, the other is drawn as a spine on the edge where it sits.
  `fold` (`SplitFold`) holds each pane's fold floor, the spine's thickness, the order of panes to keep open, and
  optionally `targetOrder` and `weight`. The layout's new `spines` give each folded pane's segment of its spine and
  `folds` each folded split (`SplitFoldGeometry`); a kept split's `needs` are the pair the fold chose. What folds
  depends on the tree, the area and the host's answers only, never on the order. Every split outside a master split
  needs an `axis` with `fold`. For consumers: lay out with `fold` and draw `panes` and `spines`; without `fold`,
  nothing changes. A folded pane that shows nothing (weight 0) stays in its fold's `panes` with no segment in
  `spines`. A repeated split `id` does not turn folding off. Where nothing folds, the layout equals the one without
  the fold only on the same `options.floor`: with `fold`, a kept split's net is on where there is no `floor`. See
  docs/decisions/0023-a-folding-split-tree-has-one-layout.md.
- **Added:** `SplitLayout.spines` and `SplitLayout.folds`, empty without `fold`; `FoldingSplitOptions`, the options
  `layoutSplitTree` takes.
- **Changed (breaking, types):** `SplitLayout` has two new required fields, `spines` and `folds`, so code that builds
  a `SplitLayout` itself (a test double, a host's own layout) must add them: `spines: new Map(), folds: []`.
- **Changed (breaking, behavior):** `layoutSplit`, `splitNeed`, `canDropOnPane`, `canSplitPane`, `dropFits`,
  `tilingDrag`, `tilingConformance` and `tilingHitConformance` throw when their options hold a `fold` key ("use
  layoutSplitTree"), so a fold is never ignored in silence: the drag and its rules do not read spines yet.
