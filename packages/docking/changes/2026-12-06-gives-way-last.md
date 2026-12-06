- **Added: `givesWayLast`.** A host can name the panels that give way last. A column holding one neither shrinks nor
  folds until every column holding none has folded; then it shrinks, then folds. Within each group the give-way order
  is as before, `kept` included. The room a fold frees goes to the content where no open column is below its width. A
  declaration: re-declared at each build, never stored. Without it nothing changes.
- **Added (conformance):** the rows `window-a-three-declared-908`, `window-a-pair-declared-908`,
  `window-b-three-declared-840` and `window-b-pair-declared-840`: the widest window rows with every card at a natural
  width above its minimum and Findings declared last. Findings keeps its width while a first-tier column is open, so
  all open fit from 908 in window A (808 without the declaration) and from 840 in window B (720). With them, one pixel
  narrower (`…-declared-907`, `…-declared-839`): the left column folds. A host that declares a panel last plays these;
  the rows without the declaration, whose cards stand at their minimums, are unchanged.
- **Fixed (conformance):** a host's id map (`CaseHost.ids`) renames the entries of `givesWayLast` too, so a declared
  row keeps its declaration under the host's ids.
