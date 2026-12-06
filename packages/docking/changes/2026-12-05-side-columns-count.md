- **`DockState.sideColumns` is a count** (additive): `sideColumns?: number | "one"`, the most columns a side may
  hold, and a side never gains a column past it. One function reads it, the new export
  **`sideColumnCap(state)`** (`Infinity` for no cap): absent or `Infinity`, no cap; a whole number of 1 or more,
  itself; any other number rounded down, never below 1; not a number, 1; nothing throws. A drag offers a new-column
  line on a side exactly when the side would hold fewer columns than its cap with the dragged item dropped on another
  side (folded columns and declared column edges, empty or not, count; a column the lift empties does not, unless
  declared). On a full side a rail stop is offered only where it puts the item into a column that exists, and no
  change function makes a column past the cap: `moveTo` with a column or rail place there, and so `dockHome`, change
  nothing, and `setSide` moves no column onto it. A state that declares nothing gets the targets it had.
- **`"one"` is deprecated:** it reads as 1. Declare `1`; `"one"` is removed in the first breaking release after hosts
  declare a number.
- **Changed (behaviour) under `"one"`:** a side that keeps a column now takes no second one from anything. A rail
  stop that would make a second, folded column there is no longer offered (26.12.11 offered it: the one way a side
  under `"one"` ended with two columns). And `moveTo` with a column or rail place, `dockHome` (whose home may be a
  column that is gone) and `setSide` (moving a column there) now change nothing on such a side, where 26.12.11 did
  not cap them. From a state within the cap, every other target is as before.
- **`mergeSideColumns(state, max?)`** (additive): each side's columns past `max` merge into its `max`-th column (by
  ring), which keeps its id and options and takes the inner columns' items after its own, by ring; the `max − 1`
  outermost stay as they are. `max` is read as the cap is; left out, it is the declared cap, or 1 with none, so a host
  that declares a cap of 2 keeps its stored two-column layouts. With `max` 1 it is the function it was. It changes no
  item's `used` or `kept`. Lowering the cap merges nothing: a host that lowers it calls the merge.
