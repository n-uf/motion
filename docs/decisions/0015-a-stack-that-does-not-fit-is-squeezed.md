# 0015: A stack that doesn't fit is squeezed, inside its length

*In progress: built on a branch, not yet on `live/motion`.*

When no item can give way and a stack is still too long, its drawn items are **squeezed**, drawn shorter than their
form's `main.min`, in one fixed order, so that every item and the » entry lie inside the stack's length at every
length. The `overflow` note says how much the stack lacks (`over`), and the rects say who gave it.

## Context

`fitStack` gives way until the forms fit: movable items take shorter forms or go into the » menu. When nothing can give
way any more (what is left drawn is fixed, or has no shorter form), the fit notes `overflow`. Until now every drawn item
was then drawn at its `main.min` from the start of the stack, so the last items and the » entry ran past its end. A
narrow title bar whose fixed parts (the window's lights, its name, a status, a page readout) filled it drew its » key
past the bar's edge, where a host's clip cut it off. The layout's menu rect and the key the host drew then disagreed,
and a host that moved the key back inside by CSS put it over the last part.

Four ways were weighed:

- **Pull the entry back to the end** (a clamp). It fixes one rect: at a small overflow it eats the gap before the entry
  and the end padding, at a larger one the entry lies over the last part, and docking's anchor line (the entry's start
  at `length − pad.end − entry`) no longer matches it. Without a menu the items still run past the end.
- **Scale everything down** when even the padding, gaps and entry don't fit. A second law beside the first; it shrinks
  an entry that would fit.
- **Spacing first**: the gaps and the padding give before any item. Nothing is cut at small overflows, but the gaps and
  the padding stop being exact in every overflowing bar, and docking must read them back from the fit.
- **Squeeze the content in one order, the spacing last.** Chosen.

## Decision

The length a stack lacks is taken in one order. Each rung goes down to 0 before the next starts:

1. the items that take no steps (fixed, not `stepping`) whose form grows (a title): they share the loss in proportion
   to their `main.min`;
2. the other items that take no steps, one at a time, in the squeeze order;
3. the items that take steps (movable items, and fixed ones with `stepping`): those whose form grows share the loss
   first, then the others one at a time, in the squeeze order;
4. the gaps, all alike;
5. the padding, both ends in proportion;
6. the » entry, cut to the length.

**The squeeze order** is the give-way order, every key of it, read at the form the item is in: the lowest `rank` first,
then unkept before kept, then the item used longest ago, and only then the later in the stack. The keys are read for
fixed items too: fixed parts a host gives one age and no `kept` go from the end backward when their ranks are equal,
and with ranks set a host says which part outlasts which. Of two movable items alike in rank and kept, the one used longer ago is at 0
before the other starts to yield (on a rail of tiles, the tile used longest ago goes out of reach first, not the one
just used); the place decides only between items alike in every key. One comparator serves the step taken, the way
back and the squeeze.

Two principles carry it:

- **Nothing the user can act on goes out of reach while something else can still yield.** Give-way already keeps a
  movable item reachable, shorter or in the menu. When nothing more can give way, the host's own parts yield first (the
  user can do nothing with them, and they come back when the stack grows), then the user's items, and the entry, the
  way to everything in the menu, last of all.
- **Elastic parts share the loss; rigid parts take it one at a time.** A title shortens gracefully, so titles share. A
  rigid part cut mid-glyph is junk, so at most one rigid part is ever partly cut.

What follows from it, the contract hosts may rely on:

- Every item and the » entry lie inside `[0, length]` along the stack, at every length.
- An item is squeezed only in a fit with the `overflow` note, and `over` accounts for all of it: what the items, the
  gaps, the padding and the entry lost.
- The gap between neighbors is exact until rung 4; a 0-long item keeps its gap, so two neighbors with a 0-long item
  between them stand two gaps apart. The entry is whole while the length is at least its size, and starts at
  `length − pad.end − entry` while the padding is whole.
- A fixed item never leaves its form. "Never gives way" means that; it no longer means "never drawn shorter".
- `main.min` is the least a form is drawn while the stack fits.
- A fit without `overflow` is exactly what it was.

**The host's duty:** clip or ellipsize every item to its rect. A rect was never shorter than its form's least before, so
a host could draw an item's content unclipped; a squeezed part drawn that way runs over its neighbor.

**docking.** A drop never makes an edge lack more length than it did: on every edge the `over` after the drop is at most
what it was with the item lifted (an edge that fits counts 0). A fixed item's floor for a drop stays its `main.min`, or
its natural length for a title ([0005](0005-growth-is-spare-room.md)), read on every edge as the shorter of that and its
length with the item lifted. So a fixed item that already lies under its floor (squeezed on an edge that overflows, or
a title under its natural width in a crowded bar that fits) never refuses a drop that leaves it as it was, and no drop
shortens it further. A side's rail counts as an edge here, its `over` read from its stack's notes. The end zone's line
is read from the » entry's rect. A squeezed item is held at the length it lands at elsewhere (its least; a movable
grower on a bar its natural), the press clamped into it, while its home landing stays where it is drawn. So is an
item lifted from any », a bar's, a column's or a rail's: it is held at the nearest form at or before its `form` that
isn't a menu form, and one with no such form at the entry's size. A 0-long movable item has no hit area, and the drops beside it are refusals (each adds
to `over`).

## Consequences

- A host's title bar keeps its » key at its place, inside the bar; the name pays for the room the key used to stick out.
- In a bar far too narrow the parts go in a set order: the name, the other fixed parts one at a time, the user's
  toolbars, the » key last. A toolbar with no menu form can reach 0 and comes back when the bar widens; nothing leaves
  the layout.
- `FitSizes.least` keeps its meaning (the floor the sizes were shared from); a squeezed item is drawn under it, and
  `tight` is 0. A divider of a squeezed stack has no range, and a drag or reset on it writes nothing.
- `stackGaps` is unchanged: a gap whose fit overflows is refused (`overflow`) before `squeezes-fixed` is asked.
- docking has no drop into the » menu: a gap target must land drawn. On a bar squeezed to 0, the places on that bar are
  refusals, and the item's drops lie elsewhere. A rail's tiles that don't fit go into the rail's » by give-way before
  any squeeze, so a rail squeezes only when it is too short for its » entry, or, for a column drawn as a rail, when its
  fixed members that don't step alone don't fit.
- A title's natural floor for a drop ([0005](0005-growth-is-spare-room.md)) does not follow from "a drop never adds to
  `over`": on a bar that fits, a drop may take a title from its natural toward its least without any overflow. The
  filter keeps that floor; the squeeze floor (the least, or the length before) does follow, and a property holds it.
- Tests: `test/stack-menu-inside.test.ts`, `test/stack-squeeze.test.ts` (placement; with `test/legacy/layout-26.11.64.ts`,
  the solver before, as reference and mutation guard), `test/squeeze-drops.test.ts` (docking).
