# 0016: A split needs what its panes need, and is decided by one ladder

*Accepted. Released in 26.12.0.*

Each split of a split tree is decided from its two sides' **needs**, the least length each lands at: a floor is a
landed length, a nested split needs its panes, a fixed length is taken as far as its box allows, and a split whose
needs don't fit is squeezed in proportion (replaced: a short room now reads the ratio, see step 5 below). One function, `decideSplit`, makes the decision for the layout and for any
host that draws or stores a split itself.

## Context

`layoutSplit` read a host's floors per split, of the split's two direct children, and a host's fixed lengths. Four
things went wrong, measured over thousands of seeded trees whose floors fit the area:

- **A floor did not land.** The ratio was clamped to `floor / (extent − gutter)` and the side then drawn at
  `extent × ratio − gutter / 2`, so a side reported at F landed up to half a gutter short of it.
- **A nested split's floor was the host's arithmetic.** A split asked for the floor of a child that is itself a split
  and never looked inside; a host that answered 0 got a row of two panes squeezed to a few px.
- **A fixed length starved its sibling.** It was taken whenever it fit with the gutter, whatever its sibling needed,
  and where it didn't fit the split fell back to its stored ratio, so one pixel moved the divider by hundreds.
- **A length across a split was never checked against its box,** so a pane could be larger than its split and overlap
  the pane below.

And where two floors could not both fit, the ratio went to 0.5: a cliff, one pixel from sides at their floors to equal
halves. Hosts that store ratios copied the clamp and the rule for when a fixed length is honoured, and wrote stand-ins
to cancel each defect.

Weighed for a fixed length that doesn't fit beside its sibling: falling back to the ratio (a cliff, and a stale ratio
takes over), dropping it (state lost to one small window), and giving up only what the sibling needs. Weighed for a
split that doesn't fit: 0.5 (a cliff), the larger floor first (the other side goes to nothing), and a squeeze in
proportion to the needs, the shape a stack already has ([0015](0015-a-stack-that-does-not-fit-is-squeezed.md))
(replaced by the short-room rule, see step 5 below).

## Decision

**The need.** With a `floor` option, a node's need along an axis is: its own floor, as the nearest split above it that
runs along the axis measures it (`floor(node, axis, split)`; where none does, 0, and `floor` is not asked); for a
split's direct child with a kept length, that length; for a nested split with an axis, the larger of its own floor and
its sides' needs (along the axis, both and its gutter, and where a ratio decides it with its net on, the least extent
at which the net's 5 % fits as well; across it, the larger). The net is a need, so the need counts it: a parent that
lands a nested split at its need never squeezes it, the net on or off. A master split and a split with no axis
report their own floor only. `fixedAcross` never enters a need, and a fixed length that is not kept never does: it
gives way. `floor` is asked at most once per node, axis and measuring split in a layout.

**The ladder** (`decideSplit`, tested in this order; E the extent, g the gutter, room `E − g`):

0. With no needs and no fixed length, the gap rule, unchanged.
1. **No room** (E under g): both sides 0, the second at the split's end.
2. **Kept:** a kept length is exact. It takes `min(length, room)`, whatever its sibling needs, and decides over a
   fixed length that is not kept. Two kept lengths take their own, the second cut at the end.
3. **Fixed:** else the first usable fixed length (an unusable first lets the second decide) takes
   `min(length, room − need of its sibling)`; it comes back pixel by pixel with the room. Where its own need (at most
   its length) and its sibling's don't fit, both are squeezed. *Replaced by
   [0019](0019-a-fixed-length-is-honoured-between-the-needs.md): the length is held between the two needs, and the
   squeeze reads its side's need whatever the length; the fixed-length exceptions below go with it.*
4. **Ratio:** else the ratio is clamped so each side lands at its need. The net (on unless a side's floor says
   `net: false`) raises each need to 5 % of the extent less half the gutter, which is the 0.05..0.95 bound while the
   needs fit; it counts here and in the squeeze only.
5. **Squeezed:** where the needs and the gutter don't fit, both sides share the room in proportion to their needs.
   *Replaced by the short-room rule ([placement.md](../placement.md), "One order of claims on a split's room"): a
   short room is decided by the ratio, clamped so neither side is under what its sibling's need leaves, for every
   split, a pinned one included.*

Across a split, a fixed length is taken when it is shorter than the cross extent; else the child takes the cross
extent.

What follows, the contract hosts rely on:

- Where every split fits, every pane lands at or above its floor along every axis a split above it runs along, except
  a pane at its own fixed length (a host's length under its floor is taken as it is) and the panes of a split node to
  which the host gives its own fixed, kept or across length shorter than its need (the splits inside it along that
  axis are squeezed at any size).
- With floors or fixed lengths, every pane lies inside the area at every size, panes under a master split aside.
- No change of the area by d moves a pane's length by more than d. The layout is a function of the tree and the area.
- Storing the ratio in effect and laying out again gives the same rects.
- A squeezed split gives both sides the same share of their needs. *Replaced by the short-room rule
  ([placement.md](../placement.md), "One order of claims on a split's room"): each side lies between what its
  sibling's need leaves and its own need, at the ratio's clamp.*

## Consequences

- `layoutSplitTree` reports each split's step and its two side needs (`SplitGeometry.step`, `SplitGeometry.needs`). A
  host that draws or stores a split itself calls `decideSplit` with those needs, and cannot disagree with the layout.
  `splitNeed(tree, axis, options)` is a tree's need laid out alone: where an area is that long, no split is squeezed by
  its needs, the net on or off, except a split node to which the host gives its own fixed, kept or across length
  shorter than its need: that length is taken as it is, the splits inside it along that axis are squeezed at any
  size, and its panes may land under their floors.
- A divider stops where a pane reaches its floor, up to half a gutter from where it stopped before. A pinned pane
  narrows smoothly when the room runs out beside its neighbor and comes back when it returns.
- With the net on, a need larger than the net leaves is squeezed instead of capped at 95 %.
- The rule that counted a room under 1 px as 1 px is gone. A split with no floors and no fixed length keeps the gap
  rule, a 0-long side included.
- A unit-square layout with px floors (for `neighbor`) no longer goes to 0.5 at every split: lay it out without floors.
- `dropFits` holds `min` to within `EPS`, since a floor of `min` lands at `min` up to float error.
- Left out: a need for a split with no axis, and a master split's need that counts its slots.
- Tests: `test/tiling-decide.test.ts`, `test/tiling-need.test.ts`, `test/tiling-need-properties.test.ts`,
  `test/tiling-floors.test.ts`; red controls in `packages/placement/scripts/split-need-mutants.mjs`; the old-vs-new
  record's rule cases with `.changes-expect/split-needs.json`.

## Date

2026-12-01.
