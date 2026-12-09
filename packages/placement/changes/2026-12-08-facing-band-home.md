- **Changed: the band of a run neighbor that faces the dragged pane reads home, not swap.** Its insert gives back the
  lift, so by the hit's own rule (a place whose result equals the lift is home) it is home: one place with the lift
  rect, a release there changes nothing, and no mark is drawn. The neighbor is now a strip, a swap rectangle with a
  home band at its facing end, and a strip; the strips keep their full length along the run, and the far side's strip
  stays with the swap. The home band is the pane's edge band on that side, never more than a quarter of the pane along
  the run, so the swap keeps at least three quarters of a neighbor whose both sides along the run are gone. A tab group
  next to the dragged pane reads home on the side facing it and keeps its other regions. A pane nudged a few pixels
  past the edge it shares with its neighbor no longer swaps the two. No option: it replaces the earlier rule for every
  host. `tilingHitConformance` adds the property `neighbor-facing-band` and returns `facingBands`, the run neighbors it
  checked, per axis, side, short neighbor and tab group.
