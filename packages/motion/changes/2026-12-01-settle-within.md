- A settle can be kept between two values: `within: { min, max }` in its config, in `settleValue`'s options and in
  `configure`. It limits how far a set velocity can carry the value: with the value and the target inside `min`…`max`,
  the value never leaves. It doesn't move the value or the target, and a target outside is still reached. It works per
  component, in the value's shape; `-Infinity` or `Infinity` leaves a side open.
- A settle never passes its target, but a speed set away from the target (`setVelocity`, or `set(target, { velocity })`)
  makes the value go on, stop and come back. With `within`, that speed is lowered just enough for the value to stop
  before the bound; a value already at the bound starts from rest. A speed toward the target, a new target, reduced
  motion (the value goes to the target at once) and a settle without `within` work as before. Clearing `within` later
  doesn't give back a speed it lowered. `Settle.within` reads the range back.
- `SettleConfig` takes the value's type as an optional parameter (`SettleConfig<number>`, `SettleConfig<Rect>`). A plain
  `SettleConfig` has no range, so code that creates, configures or drives a settle compiles as it is. A class or a test
  double that implements the `Settle` interface itself gains the `within` member to add.
