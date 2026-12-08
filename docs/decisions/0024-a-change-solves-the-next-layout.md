# 0024: A change's solve models the next layout

*Accepted: built in `layOutChange` (src/tiling/change.ts) with the aim in the split layout (src/tiling/layout.ts and
the fold's kept splits, src/tiling/fold-plan.ts).*

Where the ordinary layout leaves a pane under what it is owed, `layOutChange` solves the changed tree, writes the
ratios of that solve into it, lays the written tree out again and judges that layout. This note says how the solve is
built so that the layout judged is the solve's, and why.

## Context

A short room (the needs of a split don't fit its extent) reads the split's stored ratio, for every split, a pinned one
included. So a change that writes ratios can move the splits the next layout puts in a short room, and those are not
always the splits the solve put there. What was weighed:

- **The solve on the owed sizes, the writes followed afterwards.** The earlier solve read each pane's owed size as its
  floor and as its least size. It classed some splits differently from the next layout: a split a pin decides could be
  a short room in one and not in the other. The write then had to find, after the fact, every split the next layout
  read a ratio from: lay the written tree out, write the solve's ratio wherever that layout read a ratio in a short
  room, and lay it out again, until a pass found nothing new. That closure was built and measured. Its layouts were
  judged on the next layout of the returned tree, so they were checked, but they were not the layouts it solved: over
  the measured families the next layout differed from the solve's in thousands of changes, and some changes took a
  second or third pass.
- **The solve classes as the next layout will.** Each split is classed by the host's own floors and full least sizes,
  as the next layout will class it. Where that class reads a ratio, the solve chooses the ratio, aimed at what each
  pane is owed, and draws the split as the next layout will draw that ratio. Where the class reads a pin and least
  sizes, the solve decides as the layout will and writes nothing. Measured over more than 136,000 changes: the next
  layout of the returned tree is the solve's to the pixel in every one, every change closes on its first layout, and
  fewer ratios are written (for example 1.68 per solved change against 1.95, pins under body floors).
- **How many panes, or how much.** In a short room the shortage is fixed by the room; the ratio decides where it
  lands. Under body floors the second solve draws more panes between their owed size and their least size than the
  closure did in some places (one pane taking all of a shortage counts one, two sharing it count two). Every pane
  still gets what it is owed under both. What was chosen is the rule that draws what it solved.

## Decision

1. **The solve models the next layout.** The solve is the layout with the host's options and an aim (internal:
   `AimedSplitOptions.aim`, each pane's owed length as its floor, the net as the host's floor says, a split node's own
   floor 0). Each split is decided by `decideSplit` with the host's sides, at the stored ratio. Where that decision's
   step reads the ratio (`"ratio"`, or `"squeezed"`, a short room), the ratio is chosen by `decideSplit` on the aim's
   sides at the stored ratio, and the split is decided again with the host's sides at that ratio. The aim never changes
   how a split is classed. Under a fold the kept splits take the same aim, measured in the whole tree.
2. **One write.** The change writes the solve's ratio on every split whose ratio the solve read, where the tree does
   not store that ratio already (a stored ratio is read clamped to 0..1, 0.5 where none is stored). The comparison is
   with the stored ratio, never with the ratio the layout before the change draws: two ratios drawn alike in one
   layout are not read alike in another.
3. **The repeat is a check.** The written tree is laid out once. Every split that layout reads a ratio from in a short
   room must carry the solve's ratio, and every pane must lie where the solve laid it (to 1e-6 px); else the change
   throws, a fault of the module, never a layout committed that was not the one judged. Two decisions in a row at the
   drawn ratio give the same sides, so a split read as the solve read it draws as the solve drew it, top down.

## Consequences

- The layout judged is the layout committed and the layout solved. The tests pin it over seeded changes, with floors
  on the cases found: the next layout of the returned tree is the solve's layout; every split it reads a ratio from in
  a short room carries the solve's ratio; written-but-unread is 0; a write is weighed against the stored ratio; a split
  written is read as written; no change writes the ratio of a split whose side is collapsed.
- The solve does not find every tree that spares every pane. Under pins and chrome floors, 10 beside drops that the
  closure took are refused (against 2,014 refusals of beside drops the two share): a pane dropped into a column beside a
  pinned pane ends 0.2 px to 12 px under what it is owed, where the closure's tree, which was not the layout it solved,
  happened to spare it. A refused drop commits nothing.
- The red control "the solve classes a split by the owed sizes" puts the earlier classing back; the property of the
  next layout fails on it (`packages/placement/scripts/short-room-mutants.mjs`).
