- **Changed (breaking): a short room reads the ratio.** Where a split's room is under what its two sides need, the
  split is laid out by clamping its ratio, `clamp(room · ratio − gap / 2, room − need of b, need of a)`, for every
  caller and every split, pinned or not, with or without `min`. Before this release a short room was shared in
  proportion to the needs, whatever the ratio. A stored ratio in a short room now draws differently: in the tiling
  sweeps at 560×420 (measured at the time of the change), 73 of 150 layouts have a short room and all of them move. Outside a short room, a caller that
  passes no `min` gets the same layout as before, to the pixel. `SplitStep` `"squeezed"` keeps its name and now
  means a short room.
- **Changed (breaking): a pin gives way to its sibling's least size.** With `min(pane)` in the split options, a
  pinned side is cut only as far as the other side's least size, after both needs. The claims on a split's room are
  read in one order: the needs, then the least sizes (a pinned side's least size is capped at its pin), then the pin,
  then the ratio. Where both least sizes don't fit, the room above the needs is shared in proportion to what each
  least size asks above its need. A pin stands across window sizes, so it gives way to its sibling's least size. A
  divider is set by hand for the size seen, so it does not. Fixing a pane's size beside a pane that was dragged below
  its least size brings that pane up to its least size, and the fixed pane is drawn smaller for now. The size stored
  is the one seen at the press, and it is drawn again when the room allows. The same holds for a pane dropped with its
  pin and for a saved layout when it loads. In a sweep built to hit this (chrome floors, dividers set anywhere;
  measured at the time of the change), a press moves panes in 491 of 1,608 presses, about a third of the 1,475 that had a pane under its least size; with
  body floors, in none. Drops carrying a pin and loads were not counted.
- **Changed: `layOutChange`'s solve models the next layout.** It classes each split as the next layout will, by the
  full needs and least sizes. Where the next layout reads a ratio (a split a ratio decides, or any split in a short
  room), the solve chooses that ratio, aiming at what each pane is owed, and the change writes it; where the next
  layout reads a pin and least sizes, the solve decides as the layout will and writes nothing. The next layout of the
  returned tree is the solve's layout, to the pixel. The solve does not find every tree that would spare every pane:
  where none of its ratios does, the change is refused. A host opening a collapsed pane
  commits the tree this gives and keeps the pin as the person set it; no pin is searched for. Such an expand can leave
  another pane short. A pane left short was under its least size before the collapse, or the opening pane was: the
  opening pane is owed its whole least size, so where it had less before the collapse it can take that room from a
  neighbour that was fine. In seeded hosts with dividers set anywhere (measured at the time of the change), 1,124
  panes were left short over 3,346 expands, all already under their least size; none was a fine neighbour, though the
  rule allows it. There is no bound: such a pane can end with less than it had before the
  collapse. The pane is reported in `short` for the host to show.
- **Added: `min?: LeastSize` on `SplitOptions` and `least?: number` on `SplitSide`.** `LeastSize` moved to the
  layout module and is still exported from `@n-uf/placement/tiling`; `leastOf` is internal.
- In the drag sweeps with `min` (measured at the time of the change), refusals drop: at 900×650, from 552/1686/114 to 122/834/61 (first, second and third
  pane), and the refusals owed to a short room go from 430/860/53 to none.
