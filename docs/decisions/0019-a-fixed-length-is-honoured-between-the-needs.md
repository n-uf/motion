# 0019: A fixed length is honoured between the two needs

*In progress: built on a branch, not yet on `live/motion`.*

A fixed length that is not kept lands no shorter than its own side's need and no longer than what its sibling's need
leaves. It replaces the clause of [0016](0016-a-split-needs-what-its-panes-need.md) that took a fixed length under its
side's need as it is.

## Context

Under 0016 the fixed step took `min(length, room − need of its sibling)`, and where the needs didn't fit, it squeezed
with its own need capped at its length. So a split node given a fixed length shorter than its panes' need was drawn at
that length, and the panes inside it were squeezed at any size: the one place in the ladder where a split could fit
its area and still hold a pane under its floor. A tiling host that folds panes to keep them on their floors had to
count such a split at its length and record its squeezed panes as a known exception.

The rule for a ratio already holds a boundary between the two needs (step 4). A fixed length is another way of naming
the preferred position, so it can be held by the same clamp.

Weighed:
- **Taking the length as it is** (0016). The host's number wins, and the panes inside it lose their floors with room
  to spare.
- **Dropping the length where it is under the need.** The split falls back to its ratio, which is a cliff: one pixel
  of need moves the boundary by however far the stale ratio is.
- **Holding it between the needs.** Continuous, it gives way only as far as a need asks, and it is the ratio's own
  clamp.

## Decision

**Step 3 of the ladder** (`decideSplit`): the first usable fixed length that is not kept takes
`min(max(length, own need), room − need of its sibling)`, and its sibling takes the rest. Where the two needs don't
fit the room, both are squeezed in proportion to them (step 5), whatever the length.

What stays:
- A **kept** length is exact. It is its side's need, cut only by its box, so a split node given a kept length shorter
  than its need is still drawn at that length.
- A length **across** a split is taken when shorter than the cross extent, as before; it never enters a need.
- A pane's need is the host's floor. A host that wants a length under a pane's floor honoured reports a floor no larger
  than the length. A split node's need is its panes' need.

What follows for hosts:
- Where every split fits, every pane lands at or above its floor along every axis a split above it runs along, except
  a pane at its own kept or across length and the panes of a split node given a kept or across length shorter than its
  need.
- `splitNeed`: at an area that long, no split is squeezed, with the same two exceptions.
- Continuity holds: at `own need + sibling's need = room` the clamp and the squeeze give the same lengths.

## Consequences

- A host that pinned a pane under its floor and relied on the pin being drawn as given now sees it at its floor unless
  it reports the floor as at most the pin.
- Tests: `test/tiling-decide.test.ts` (held between the needs, seeded; squeezed by needs), `test/tiling-need.test.ts`
  (a pinned split node lands at its need), `test/tiling-floors.test.ts` (a pane's floor raises a length under it),
  `test/tiling-need-properties.test.ts` (the spec ladder, and the floor property's skip narrowed to kept and across
  lengths). Red controls in `packages/placement/scripts/split-need-mutants.mjs`.
