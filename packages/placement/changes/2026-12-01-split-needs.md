### What a split needs

- **Changed (breaking, behavior): a floor is a landed length.** A side whose floor is F lands at F or more wherever
  its split's needs and gutter fit the extent, and no net raises a need past that. Before, a side reported at F landed
  up to half a gutter short of it. `SplitGeometry.ratio` is the ratio in effect, so the divider of a clamped split
  moves by up to half a gutter.
- **Changed (breaking, behavior): a nested split's floor is what its panes need.** A side that is a split with an axis
  needs both its sides and its gutter along that axis (where a ratio decides it with its net on, room for the net's
  5 % as well, so its parent never squeezes it at its need), and the larger of its sides across it, down to each
  pane's floor; a floor the host reports for the split itself counts where it is larger. `floor(child, axis, split)` is asked
  of every node this reads, at most once per node, axis and split in a layout, `split` being the nearest split above
  the child that runs along `axis`; where no split above a node runs along `axis`, nothing is asked and its own floor
  is 0. A master split, and a split that takes its axis from its box, report their own floor and are not looked into.
- **Changed (breaking, behavior): a fixed length is taken as far as its box allows.** Along a split it takes at most
  the extent less the gutter and its sibling's need, and comes back pixel by pixel with the room; it no longer falls
  back to the stored ratio when it doesn't fit. Where the first side's length is not usable (0, negative, not finite),
  the second side's is tested the same way; before, it was never read. Across a split, a length larger than the
  split's box takes the box; it used to make the pane larger than its box.
- **Changed (breaking, behavior): `keep` means exact.** A kept length is cut only by its box (the extent less the
  gutter), whatever its sibling needs; it decides its split over a fixed length that is not kept, first or second;
  and it is its pane's need. Before, `keep` only mattered where both sides kept a length; two kept lengths that don't
  fit now end at the split's end instead of running past it.
- **Changed (breaking, behavior): a split that doesn't fit is squeezed.** Where its needs and its gutter don't fit its
  extent, both sides share the room in proportion to their needs, instead of the ratio going to 0.5. A side with no
  floor then gets nothing, unless the net is on. Where the extent is shorter than the gutter, both sides are 0 long
  and the second starts at the split's end. The rule that counted a room under 1 px as 1 px is gone.
- **Changed (breaking, behavior): the net is a need.** Where it is on (neither side's floor says `net: false`) and a
  ratio decides the split, each side needs at least 5 % of the extent less half the gutter: the 0.05..0.95 bound while
  the needs fit. Where a need is larger, the split is squeezed, so the larger side is no longer capped at 95 %. A split
  a fixed length decides has no net.
- Without `floor` and without fixed lengths, a split lays out exactly as before.
- **Added: `decideSplit` and `splitNeed` in `./tiling`.** `decideSplit(extent, gutter, ratio, a, b)` is one split's
  decision, the one the layout makes: both sides' lengths, the ratio in effect and the step that decided (`no-room`,
  `kept`, `fixed`, `ratio`, `squeezed`). `splitNeed(tree, axis, options)` is the least length a tree lands at along an
  axis, laid out alone: at an area that long no split is squeezed, the net on or off, except a split node to which
  the host gives its own fixed, kept or across length shorter than its need (that length is taken as it is, the
  splits inside it along that axis are squeezed at any size, and its panes may land under their floors).
  `SplitGeometry` gains `step` and `needs` (the split's two side needs, what a host passes to `decideSplit`; null
  without `floor` and for a master split).
- `dropFits` holds `min` to within `EPS`, so a pane that lands exactly at a floor equal to `min` passes.
