- **Changed (breaking): a short room reads the ratio.** Where a split's room is under what its two sides need, the
  split is laid out by clamping its ratio, `clamp(room · ratio − gap / 2, room − need of b, need of a)`, for every
  caller and every split, pinned or not, with or without `min`. Before this release a short room was shared in
  proportion to the needs, whatever the ratio. A stored ratio in a short room now draws differently: in the tiling
  sweeps at 560×420, 73 of 150 layouts have a short room and all of them move. Outside a short room, a caller that
  passes no `min` gets the same layout as before, to the pixel. `SplitStep` `"squeezed"` keeps its name and now
  means a short room.
- **Changed (breaking): a pin gives way to its sibling's least size.** With `min(pane)` in the split options, a
  pinned side is cut only as far as the other side's least size, after both needs. The claims on a split's room are
  read in one order: the needs, then the least sizes (a pinned side's least size is capped at its pin), then the pin,
  then the ratio. Where both least sizes don't fit, the room above the needs is shared in proportion to what each
  least size asks above its need. A pin stands across window sizes, so it gives way to its sibling's least size. A
  divider is set by hand for the size seen, so it does not.
- **Changed: `layOutChange` writes the ratio a short room draws** where the ordinary layout reads it. The owed solve
  reads what each pane is owed as `min`, so the pins in that solve give way too.
- **Added: `min?: LeastSize` on `SplitOptions` and `least?: number` on `SplitSide`.** `LeastSize` and `leastOf` now
  live in the layout module and are still exported from the package root.
- In the drag sweeps with `min`, refusals drop: at 900×650, from 552/1686/114 to 122/834/61 (first, second and third
  pane), and the refusals owed to a short room go from 430/860/53 to none.
