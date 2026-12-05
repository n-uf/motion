# 0023: A folding split tree has one layout

*Accepted: the layout, the drag's layouts and verdicts, its hit and both conformance runs over it are built, with the
strip option (a segment floor and the host's rail offset).*

A tiling host on a small screen folds its split tree: where a split cannot keep both sides on their floors, one side
stays open and the other is drawn as a spine, a thin strip on the edge where it sits. `layoutSplitTree(tree, area,
{ ...options, fold })` is that layout, so what the host draws, what a drag hits and what is judged to fit come from one
function.

## Context

The host the planner comes from drew its folded layout with its own planner and laid its drag out with placement's
`layoutSplitTree` without the fold. The two disagreed wherever something folded: a drop aimed at a pane drawn open
was judged against rects that were not on screen, and a pane carried into a folded area could land where the preview
had not shown it. What was weighed:

- **One function, or two kept in step.** Two layouts kept in step need a test of their equality on every input; one
  function needs none. The planner moves to placement whole, with its steps, its count rule and its rails, and the host
  keeps only its floors and pins as answers to `fold.floor`, `fixed` and `fixedAcross`.
- **Zero change on the way.** Two golden corpora, generated from the planner as it was over its whole fold
  population (547 trees and configs, every size, every pane shown as the first of the order), pin every step list the
  planner asked for (34,138), every split it judged (10,698), every layout (14,221) and every sideways fold's flip
  preview (8,755). The port gives the same answers, to 1e-6 px.
- **What chooses the side that shows.** What folds never depends on the order; the order picks the side of each fold
  that shows. Two orders were weighed for a pane carried in by a drag: *stable folds* (the panes held open first, the
  carried pane last) and *open first* (the carried pane first). Open first was chosen; its figures follow.
- **Words.** A tiling fold, a spine and a rail are this layout's own: not a stack's `fold` form or `folded` flag, nor a
  docked item's folded form.

Measured over the same population, each case's focus history and every open pane as the focus: 14,221 arrivals of a
carried pane, 47,109 panes open before them. "Default" places the carried pane as a new root split's second side;
"beside" places it next to the focused pane.

**Table A: per arrival, the panes hidden, the carried pane counted.**

| Placement | Order | Arrivals where a pane seen or carried becomes a spine | Panes open before that fold | Carried pane on a spine | Panes hidden per arrival |
| --- | --- | --- | --- | --- | --- |
| Default | Stable folds | 9,269 of 14,221 (65.2 %) | 15,265 of 47,109 (32.4 %) | 0 | 1.07 |
| Default | **Open first** | 9,269 (65.2 %) | 6,258 (13.3 %) | 4,613 (32.4 %) | **0.76** |
| Beside | Stable folds | 8,298 (58.4 %) | 9,564 (20.3 %) | 0 | 0.67 |
| Beside | **Open first** | 8,298 (58.4 %) | 2,044 (4.3 %) | 7,520 (52.9 %) | **0.67** |

Both orders hide something in exactly the same arrivals: those where the carried pane cannot be open without closing
one. With the default placement, open first hides 29 % fewer panes; beside the focus it hides as many, trading an old
pane for the carried one (957 arrivals, 6.7 %, hide both).

**Table B: the end of a carry under open first.** At a drop or a cancel the placed pane becomes the first of the order
and is drawn open; the order becomes "the carried pane, then the panes open at the lift, then the rest", and stays. So
the change stable folds made on arrival is made at the end instead, only where the carried pane was a spine:

| Placement | Arrivals that fold again at the end | Panes open at the lift that fold at the end |
| --- | --- | --- |
| Default | 4,613 of 14,221 (32.4 %) | 9,058 of 47,109 (19.2 %) |
| Beside | 7,520 (52.9 %) | 7,520 (16.0 %) |

**Table C: the lift and the base (the named case).** The base of a drag (the tree with the subject released) laid out
with the lift's open panes first: 576 of 146,048 panes open at the lift (0.39 %) fold in the base, in 521 of 47,109
drags (1.1 %); with no order, 14,917 (10.2 %). It is always the named case: the base folds a split the lift kept (the
order picks sides only, so a pane open at the lift folds only where its split's fold changed).

**Table D: the places a drag offers** (a swap and four sides on every pane open in the base, `min` 0): 808,110 places.
50,823 (6.3 %) close at least one other pane open at the lift; 57,718 of 3,033,498 such panes (1.9 %); at most 4 in
one place; swaps 5,433 of 161,006 (3.4 %), sides 45,390 of 647,104 (7.0 %). The pane dropped beside folds in 142,445
places (17.6 %), almost all sides. The subject is never a spine in a place (0 of 808,110), so with the subject first a
refusal for room can only mean "under its floor".

## Decision

> **A folding split tree has one layout.** `layoutSplitTree` with `fold` gives the open panes, the kept splits (their
> `needs` the pair the fold chose), each folded pane's spine segment and each fold. What folds depends on the tree, the
> area and the host's answers only: a split folds only where folding keeps strictly more panes open on their fold
> floors (a tie stays open, the middle chooses between equal pairs), each split judged at the length its parent counted
> for it. The order picks only the side of a fold that shows. The same input gives the same layout; every open pane and
> spine lies inside the area, none overlapping; every pane that shows is open once or on a spine once. `layoutSplit`,
> `splitNeed`, `canDropOnPane`, `canSplitPane` and `dropFits` throw on a `fold`; the conformance runs take one.

- `fold.floor` is the host's whole fold floor, pins included; placement takes the larger of it and 1 px. A pin the fold
  counts is read through `fixed` along the parent's axis, else `fixedAcross`, at 1 px or more.
- A kept split is drawn from its ratio as `decideSplit` decides it, on its sides' chosen needs, `net` read from the
  host's `floor` (on without one).
- A fold that joins an enclosing fold's rail on the same edge has no spine or gap of its own; a rail is cut into
  segments by the panes that show in each fold on it, each fold's spine into equal segments, one per pane that shows;
  a pane that shows nothing has no segment.
- The steps are kept in a memo keyed by node identity and the identity of the host's answers (`fold.floor`,
  `fold.weight`, `fixed`, `fixedAcross`), with the gap, handle and spine; never by the order.
- A flip preview (a spine opened) is the layout with the order "its target, then every pane open in the drawn layout,
  then the drawn order".
- With open first, the order of a drag is "the carried pane, then the panes open at the lift, then the rest".
- The drag lays every tree out with the fold: the lift with the host's order, the base with the panes open at the lift
  first, each change with the subject first, then those; each result carries its order, and a commit stores the
  change's. A pane the base folds is refused `folded` (the named case keeps its target on the lift basis, every place
  refused); under a fold the one verdict on room is `fit`: the subject open and at least `min`, the pane dropped on
  may fold. A subject folded at the lift has its spine segment as its lift rect and no home.
- A painted strip is read as painted and moves nothing (below): over a rail of the frame on screen the read names the
  pane painted there, and the frame stays.

### A painted strip moves nothing

A drag that draws the landed layout (the base basis) shows a frame that follows the hold: the base with nothing held,
the lift at home, `after(held)` for a place. Its open panes are tested against the base while another frame may be
painted; that is how that preview works. A spine, though, means something by being painted ("nothing here"), so it is
read from the frame on screen, never from the base. Releasing the subject can open a pane the lift folds, or move a
rail, so a spine painted at home may lie over an open pane of the base.

Two ways to make a strip stable were weighed. Taking the hold away over a strip moves the frame to the base, where
that strip is gone, and the next pointer sample takes a place there: it delays the drop by one sample. Keeping a frame
apart from the hold needs state the read does not carry, and from a held place it shows a result a release does not
give. The rule taken:

> **A painted strip is read as painted and moves nothing.** Over a rail of the frame drawn for the hold, at the host's
> offsets, the read names the pane painted there and the frame stays: on the lift basis (whose frame is always the
> lift) nothing is held; on the base basis the hold stays as it was. Home stays home and a release puts the pane back;
> a held place stays held and a release commits it as previewed; nothing stays nothing. Off those rails the hold is the
> basis's zone map.

- `hit.foldedAt(point)` keeps its shape and stays pure: it answers with nothing held. During a drag the strip under
  the pointer is `read(...).folded`.
- `railOffset` is asked with the folds of the frame drawn for the hold being read, so a host keys each rail by its
  fold's `id` (the index is that frame's own; a fold with no `id` has no key that stays the same across frames) and
  passes the hold whose frame is painted.
- The property, per basis, hold, frame drawn and offsets: (1) the read names the pane `paintedSpines(frame, offsets)`
  paints at the point, none in a gap; (2) the hold after the read draws the same frame, and a second read, stepped
  again 0.5 px along the same strip, holds the same; (3) a release gives what the frame shows; (4) no hold changes to a place there; (5) off the frame's strips the
  hold is the basis's map, and without a fold every answer is as before. Tested in
  `test/tiling-fold-strip-frame.test.ts` and the conformance run's `spine-no-place`.

### The segment floor and the rail offset

On a short rail shared by many folds a segment falls to a few pixels, too short to read or hit. Two answers were
weighed: cap how many folds share a rail (it changes what folds, so the one layout would depend on a drawing limit), or
let the rail's content run past its box and the host move it. The second is taken, as one field and one host callback:

- `SplitFold.segmentFloor`: the floor used is the smaller of it and the rail box's length, so one pane alone never
  runs past its box. It applies to a rail whose shortest segment would fall under it, and then every segment on that
  rail is that long (one rule per rail, not per segment, so segments stay equal and in order); a fold whose panes all
  show nothing takes one length. It moves nothing but segments: what folds, the open panes and the orders are the
  layout's without it.
- `spines` stay content positions; `railContentLength` says how long the content is. One pure function,
  `paintedSpines`, moves each segment by the host's offset and cuts it to its box, and the drag's hit reads that same
  function, so every painted strip reads as painted.
- `TilingDragOptions.railOffset(rail, index)` is the host's: asked with the fold heading the rail in the frame drawn
  for the hold, read at every hit read (the host moves the strip during a drag), never clamped (a host past the end sees segments cut, not a hidden
  correction), and a value that is not a finite number (NaN, ±Infinity, not a number) reads 0. Placement keeps no
  offset and moves no content: there is no movement at a rail's end.

## Consequences

- One source of geometry: a host draws `panes` and `paintedSpines` (`spines` where a rail's content fits its box), and
  a drag laid out with the same options and offsets judges the same rects. Every painted strip reads as painted; on
  the base basis the open panes are tested against the base while another frame may be painted. The conformance runs
  take a fold.
- **The cost of open first:** a carried pane held as a spine opens at the end, and the layout folds again once around
  it (Table B). Stable folds would have made that change on arrival instead, in more panes with the default placement.
- **The named case:** the base can fold a split the lift kept (Table C); a pane open at the lift and folded in the base
  is a refused target, never a silent miss.
- Every split outside a master split needs an `axis`: a split with none divides its box along the longer side, which a
  count made bottom-up cannot know. A master split never folds.
- Without `fold`, every layout is as before, and `spines` and `folds` are empty.
- The figures above belong here, not in tests: a rate in a test fails on any change to the planner. The tests carry the
  structural bounds: `test/tiling-fold-properties.test.ts` (the properties over seeded trees, and the rules by example),
  `test/tiling-fold-steps.test.ts`, the golden tests `test/tiling-fold-steps-golden.test.ts` and
  `test/tiling-fold-golden.test.ts`, the drag `test/tiling-fold-drag.test.ts`, the hit and the strip option
  `test/tiling-fold-hit.test.ts`, a painted strip in every frame `test/tiling-fold-strip-frame.test.ts`; red controls in `packages/placement/scripts/tiling-fold-mutants.mjs`.

## Date

2026-12-04.
