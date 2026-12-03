# 0021: A pin is a form's level

*In progress: built on a branch, not yet on `live/motion`.*

A form carries two numbers for the give-way order: `level`, a pin, and `rank`, the order within a level. The solver
compares the level first, then the rank. Neither is validated: `formLevel` and `formRank` read every value, and the
solver and every host read them through those two. `RANK_LEVEL` goes.

## Context

26.12.2 (published 12-01) pinned a form by adding `RANK_LEVEL` (1000) to its rank, and docking decoded the pin back
out of the rank as its multiple of 1000 to rank a rail's » after every drawn form of one level. That made one number
carry two meanings, so:

- a priority of 1000 or more carried a step past a pin, though a pin promises every lower level gives way first;
- a host rank of 1000 or more read as a level, and a negative one could not be decoded at all, so docking refused it
  (`solve` threw a `RangeError` for a negative rank on a rail member);
- docking had to know the encoding: a library rule living in a consumer's arithmetic.

`RANK_LEVEL` was a stand-in for a field the form did not have yet, published in 26.12.2 and removed in the next
release, not a pattern to repeat.

Weighed:
- **Keep one number, validate it** (bands of 1000, a range check). Every reader still decodes, a priority still crosses
  a band, and a host's out-of-band rank becomes an error at run time.
- **One field per meaning, read one way** (chosen). The pin cannot be reached by a rank or a priority, ranks are free,
  and docking reads both without decoding.

## Decision

- `StackForm.level` (default 0): a whole number, 0 or more; anything else reads 0 (`formLevel`). `StackForm.rank`
  (default 0): any finite number, negative included; anything else reads 0 (`formRank`). Ranks are relative: adding
  one number to every rank of a stack changes nothing.
- The give-way order is level, then rank, then unkept before kept, then the item used longest ago, then the later in
  the stack, everywhere the solver orders steps: giving way, a batch into the », growing back, and the squeeze.
- A batch into the » takes only items whose menu form is of a level no higher than the lowest level of another step
  still open.
- `controlLadder`'s `keep` sets `level` on the partial folds, the fold, the menu and the column's menu; its ranks are
  the same at every `keep`.
- Docking adds a priority to the rank, never to the level. A rail's » form takes its member tile's level and ranks one
  after the largest rank of any form in the stack that isn't a menu form, at every level, plus the item's priority:
  no floor, and a pin cannot move it. Every path docking hands forms to the solver on keeps the host's level.
- Nothing is refused: no reader throws for any rank or level.
- A pin holds beside a growing title too. While a title holds its natural length, steps are taken only at the lowest
  open level, the title's own shrink counted as a step of its form's level: every step of a lower level comes first,
  whatever its kind (a batch into the » included), then the same-group steps at the title's level, then the title shrinks, and only then the other
  steps of its level and every step of a higher level. A pinned group hides a control only after the title
  is at its least and no lower-level group has a step left. Its tier steps carry no level, so its controls still
  shorten before the title does.

  Weighed: **the title's rule first** (its same-group steps at every level, as before levels: a pinned group's partial
  folds are `row` steps, so it hid controls while the title kept its natural length, as in a window title bar whose
  name grows beside a pinned zoom group) and **the pin first** (chosen): a pin is a promise about every lower step, and
  the title's shrink is one of them.

What stays: a stack with no level anywhere orders as before, at every rank, a title's hold included.

## Consequences

- A host that pinned a form by adding 1000 to its rank moves that pin to `level`. On a bar its form orders as before;
  in a column drawn as a rail, a rank of 1000 or more is now a rank, so panel tiles go into the » after such a form
  steps, not before.
- A bar with a growing title and a pinned group now shrinks the title before the pinned group hides a control: a
  visible change wherever a host pins a group beside a title.
- A priority can no longer carry a step past a pin, and a pinned rail member's tile goes into the » only after the
  members of a lower level.
- Proven by `packages/placement/test/stack-level.test.ts` and the level rows of `packages/docking/test/rail-menu.test.ts`,
  each rule with mutants in `packages/placement/scripts/form-level-mutants.mjs` and
  `packages/docking/scripts/rail-menu-mutants.mjs`.
