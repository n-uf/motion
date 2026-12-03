- **Changed (behavior):** a rail's » reads each form's rank and level through placement's `formRank` and `formLevel`.
  A negative rank on a rail member is no longer refused (`solve` no longer throws a `RangeError`), and a rank of 1000
  or more is a rank, no longer read as a pin. The » form takes its member tile's level, so a pinned member goes into
  the » only after the members of a lower level; it ranks one after the largest rank of any form in the stack that
  isn't a menu form, at every level, so a pin or a priority still moves only its own item. Every form docking hands
  the solver (with a priority added, in a column's tray, or sliced at a rail tile) keeps the host's level. A host that
  pinned a form by adding 1000 to its rank moves the pin to `level` (see placement's changelog).
