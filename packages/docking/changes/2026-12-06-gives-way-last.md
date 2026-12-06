- **Added: `givesWayLast`.** A host can name the panels that give way last. A column holding one neither shrinks nor
  folds until every column holding none has folded; then it shrinks, then folds. Within each group the give-way order
  is as before, `kept` included. The room a fold frees goes to the content where no open column is below its width. A
  declaration: re-declared at each build, never stored. Without it nothing changes.
- **Added (conformance):** the rows `window-a-three-declared-808`, `window-a-pair-declared-808`,
  `window-b-three-declared-720` and `window-b-pair-declared-720`, the widest window rows with Findings declared last.
  Their columns stand at their minimums, so they fit at the same widths as the rows without a declaration.
