- **Added: `givesWayLast`.** A host can name the panels that give way last. A column holding one neither shrinks nor
  folds until every column holding none has folded; then it shrinks, then folds. Within each group the give-way order
  is as before, `kept` included. The room a fold frees goes to the content where no open column is below its width. A
  declaration: re-declared at each build, never stored. Without it nothing changes.
