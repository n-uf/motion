- **Changed (breaking):** a form pinned by adding 1000 to its rank moves that pin to `level` (`StackForm.level`, a
  whole number 0 or more). Such a form still orders the same on a bar, but in a column drawn as a rail it now counts as
  a rank of 1000 or more, so panel tiles go into the » after it steps, not before. The give-way order reads the level
  first, then the rank, everywhere: giving way, a batch into the » (which never takes a step into a higher level while
  a lower one is open), growing back and the squeeze, so a priority can no longer carry a step past a pin.
  `controlLadder`'s `keep` now sets `level` on the partial folds, `fold`, `menu` and the column's menu, and its ranks
  are the same at every `keep`. `RANK_LEVEL` is removed. A rank may be any finite number, negative included, and ranks
  are relative. See docs/decisions/0021-a-pin-is-a-forms-level.md.
- **Changed (breaking, behavior):** a bar with a growing title and a pinned group now shrinks the title before the
  pinned group hides a control. While a title holds its natural length, steps are taken only at the lowest open level,
  the title's shrink counted at its own level, so a title given a level shrinks after every step of a lower level,
  whatever its kind; the pinned group's tier steps (level 0) still shorten its controls before the title shrinks.
  Before, the pinned group's partial folds, being `row` steps, were taken while the title kept its natural length.
- **Added:** `formLevel` and `formRank`, the one reading of a form's level (a whole number, 0 or more; anything else
  0) and rank (any finite number; anything else 0).
