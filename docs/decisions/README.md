# Decisions

A decision record keeps one settled rule of the libraries: why it is the rule, what it is, and what follows from it. Each is one file, `NNNN-short-name.md`, numbered in the order it was settled. Numbers are never reused. A rule that changes gets a new record, and the old one says which record replaced it.

Each record has four parts:
- **Context:** the problem, and what was weighed.
- **Decision:** the rule, stated so a test can pin it.
- **Consequences:** what the rule makes true, what it costs, and the tests that guard it.
- **Date:** when it was settled (and the release that shipped it).

A rule that is decided and built on a branch, not yet on `live/motion`, gets its record with an *In progress* line at the top; the line goes when it lands. [concept.md](../concept.md) lists every record with its status.

A proposal ([`../proposals/`](../proposals/)) that ships leaves its accepted rules here.

## Index

The landing model's distance bound is 0001. Three shipped rules have no record yet, and are added as they are written up: the one-preview drag model, place guides and empty lanes, and panel columns by halves with toolbars at the nearest spot.

| # | Decision | Date |
|---|---|---|
| 0001 | [The hand rule](0001-the-hand-rule.md): the landing is the nearest in its lane, within `max(48, g / 2 + 6)` px of the pointer | 2026-11-20 |
| 0002 | [A held frame's marks follow the edge as drawn](0002-held-marks-follow-the-drawn-edge.md): marks clip in the layout they are drawn in, the hit rect as seen | 2026-11-20 |
| 0003 | [One layout per held place of a drag](0003-one-layout-per-state.md): a held frame draws `after(held)`, which its release commits, while its room is open; the landing model takes a held place | 2026-11-20 |
| 0004 | [A fixed item may still step](0004-a-fixed-item-that-steps.md): `fixed` is a reserved place; `stepping` lets it take steps, read through `itemSteps` | 2026-11-20 |
| 0005 | [Growth is spare room](0005-growth-is-spare-room.md): a grower owns its natural length; drop room reads the growth-off layout; a movable grower takes its bar's free span | 2026-11-20 |
| 0006 | [No input of a solve comes from its own output](0006-keep-clear-anchored-to-the-layout.md): keep-clear rects anchored to the content, resolved inside `solve` | 2026-11-20 |
| 0007 | [What the hand does to a float moves nothing else](0007-what-the-hand-does-moves-nothing-else.md): what the hand covers it wins; an untouched float never moves | 2026-11-20 |
| 0008 | [Reach only adds](0008-reach-only-adds.md): a reach strip never takes another target's own hit | 2026-11-20 |
| 0009 | [One layout per held place of a tiling drag](0009-one-layout-per-tiling-place.md): `tilingDrag(...).after(held)` over a host's adapter; home is the gap the release leaves | 2026-11-22 |
| 0010 | [Three layouts, one job each](0010-three-layouts.md): `room` for which places exist, the landings for the aim cut, `shown` for drawing (in progress) | 2026-11-22 |
| 0011 | [Which item counts as docked is the item's declaration](0011-which-item-counts-as-docked.md): `countsAsDocked` | 2026-11-22 |
| 0012 | [One zone map per tiling drag, and swap-only run neighbors](0012-one-zone-map-per-tiling-drag.md): the hit is built once at the lift on the lift or the base, one hold rule; a side takes an insert only for a new arrangement | 2026-11-23 |
| 0013 | [The grab is a function of the form the item is laid in](0013-grab-as-a-function-of-the-form.md): one function every reader reads, a plain point its twin; `grab` on every `DockAfter`; the held copy at the pointer less it | 2026-11-23 |
| 0014 | [A frame gap is not a rest](0014-a-frame-gap-is-not-a-rest.md): a gap is a rest only when the pointer was seen resting or moved across it at under half the hand's speed; else the hand carries on, the lost frames filled in (released in 26.11.61) | 2026-11-23 |
| 0015 | [A stack that doesn't fit is squeezed](0015-a-stack-that-does-not-fit-is-squeezed.md): when nothing can give way, the drawn items are drawn under their least in one order (the fixed parts, then the user's items, then the gaps, the padding and the » entry), every rect inside the length; hosts clip each item to its rect; a drop never adds to an edge's `over` (released in 26.12.0) | 2026-12-01 |
| 0016 | [A split needs what its panes need](0016-a-split-needs-what-its-panes-need.md): a floor is a landed length, a nested split needs its panes, a kept length is exact, a fixed length is taken as far as its box allows, a split that doesn't fit is squeezed in proportion (*replaced by the short-room rule: a short room reads the ratio, clamped between the needs*); one decision, `decideSplit`, for the layout and its hosts (released in 26.12.0) | 2026-12-01 |
| 0017 | [The release velocity is motion's, and a settle can be kept within a range](0017-the-release-velocity-and-a-settle-within-a-range.md): `releaseVelocity(samples, endedAt, { lookback, rest })`, px per ms, carried by the paged swipe's `settling`; `within: { min, max }` lowers a speed set away from the target just enough for the value to stop before the bound (released in 26.12.0) | 2026-12-01 |
| 0018 | [A target before a jumped rect is seen is a jump](0018-a-target-before-the-first-frame-is-a-jump.md): a rect placed by `add` or `jumpTo` is seen once a frame of the loop has ended after it reached the screen; `hold` and `glideFrom` count as seen on the caller's word; a jump asks the loop for one frame, a task, not a movement (released in 26.12.1) | 2026-12-01 |
| 0019 | [A fixed length is honoured between the two needs](0019-a-fixed-length-is-honoured-between-the-needs.md): a fixed length that is not kept lands at `min(max(length, own need), room − need of its sibling)`, so a split node pinned shorter than its panes' need lands at that need; where the needs don't fit, both sides are squeezed by them; a kept length stays exact; replaces 0016's fixed-length clause (released in 26.12.3) | 2026-12-02 |
| 0020 | [A rest no frame drew counts for nothing at the release](0020-a-rest-no-frame-drew-counts-for-nothing.md): a release point that differs from the last frame's, taken as one more sample the hand's rest gap or more after the last `update`, counts none of the time between: the landing model reads its step as unknown and adds nothing to a slide, the drag intent stamps it at the last `update`'s time with that update's speed; a slow page docks late, never falsely (released in 26.12.4) | 2026-12-03 |
| 0021 | [A pin is a form's level](0021-a-pin-is-a-forms-level.md): `StackForm.level` before `rank`, both read by `formLevel` and `formRank`, nothing refused; `controlLadder`'s `keep` is a level; a rail's » takes its member tile's level and ranks after every base; `RANK_LEVEL`, a stand-in published in 26.12.2, is removed (released in 26.12.4) | 2026-12-03 |
| 0022 | [A rebase moves the frame, not the items](0022-a-rebase-moves-the-frame-not-the-items.md): a rebase changes no pixel; `LayoutMotion.rebase(dx, dy, { except })` subtracts the frame's move from every drawn rect, target and box and keeps velocity, the fade and seen-ness in both directions; batched, it asks the loop for one write, not a movement (released in 26.12.6) | 2026-12-04 |
| 0023 | [A folding split tree has one layout](0023-a-folding-split-tree-has-one-layout.md): `layoutSplitTree` with `fold` draws, hits and judges from one set of rects; what folds depends on the tree, the area and the host's answers, never on the order; a split folds only for strictly more panes open; the order "open first" for a carried pane, its cost a refold at the end (in progress) | 2026-12-04 |
| 0024 | [A change's solve models the next layout](0024-a-change-solves-the-next-layout.md): `layOutChange` classes each split as the next layout will and aims only the ratios that layout reads at what each pane is owed; one write, weighed against the stored ratio; the repeat is a check that throws; the next layout of the returned tree is the solve's (in progress) | 2026-12-07 |
