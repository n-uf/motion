- **Added:** a folding split tree. `layoutSplitTree(tree, area, { ...options, fold })` folds a split that cannot keep
  its panes on their fold floors: one side stays open, the other is drawn as a spine on the edge where it sits.
  `fold` (`SplitFold`) holds each pane's fold floor, the spine's thickness, the order of panes to keep open, and
  optionally `targetOrder` and `weight`. The layout's new `spines` give each folded pane's segment of its spine and
  `folds` each folded split (`SplitFoldGeometry`); a kept split's `needs` are the pair the fold chose. What folds
  depends on the tree, the area and the host's answers only, never on the order. Every split outside a master split
  needs an `axis` with `fold`. For consumers: lay out with `fold` and draw `panes` and `spines`; without `fold`,
  nothing changes. See docs/decisions/0023-a-folding-split-tree-has-one-layout.md.
- **Added:** `SplitLayout.spines` and `SplitLayout.folds`, empty without `fold`; `FoldingSplitOptions`, the options
  `layoutSplitTree` takes.
- **Changed (breaking, behavior):** `layoutSplit`, `splitNeed` and `canDropOnPane` throw when their options hold a
  `fold` key ("use layoutSplitTree"), so a fold is never ignored in silence.
