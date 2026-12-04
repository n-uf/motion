- **Added:** `LayoutMotion.rebase(dx, dy, { except })`: when the frame a host measures its rects in moves on screen by
  (dx, dy) (a bar appears above the items), motion moves every item's drawn rect, target and box by the opposite, so
  nothing moves on screen and the next targets glide from where the items are. It keeps each item's velocity, its
  appearance and whether a jumped rect has been seen, so a rect no frame showed still never starts a glide. The moved
  box reaches the drawable through `layOut` (the same size, a new place); batched, the loop is asked for one write, not
  a movement. Call it first in the commit; `except` names items not measured in that frame. A number that is not
  finite reads as 0, and (0, 0) does nothing.
