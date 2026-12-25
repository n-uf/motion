# @n-uf/placement

Versions are calendar versions, `YY.M.R` (year, month of the release, counter within the month), shared with
`@n-uf/motion` and `@n-uf/docking`: the packages carry the same version, and a release bumps them all.

Unreleased entries live in `changes/` until a release joins them.

## 26.12.23

- **Removed:** the deprecated exports from `@n-uf/placement/tiling`: `layoutSplit` (use `layoutSplitTree(tree, area, options).panes`) and the conformance re-exports (`tilingConformance`, `tilingHitConformance`, `tilingSubjects`, `TILING_PROPERTIES`, `TILING_HIT_PROPERTIES`, `TilingConformance`, `TilingHitConformance`, `TilingProperty`, `TilingHitProperty`, which live on `@n-uf/placement/testing`).

## 26.12.22

- **Internal:** `FORM_KIND_TRAITS` has no prototype, so a kind named like an object's own property (`"constructor"`, `"toString"`, `"__proto__"`) looks up as `undefined`, as any kind it doesn't list.
- **Added: `@n-uf/placement/solver`, a drag over any layout model.** Write a `PlacementSolver` (how a state is laid out, which places it has as convex zones, what each commits) and `placementDrag(state, subject, { solver, area, scroll? })` gives home, one layout per held place, the zone map fixed at the lift and the one hold rule. A solver withholds a place by giving no preview (`"withheld"`); `scroll` is asked at every read. `PlaceZone.group` says what a zone belongs to: the travel measure keeps a place inside its own group only, and zones with no group share none.
- **Added: `@n-uf/placement/strip`, a layout that is no split tree.** `scrollingStrip` is a strip of columns, each with its own width, that scrolls past the area: swap, insert beside, join as tabs, and a drop zone at its end.
- **Added: `@n-uf/placement/testing`.** `placementConformance(states, { solver, area })` runs the properties of a drag on any solver, a host's own included. It fails where a required property was never checked.
- **Added: `splitSolver` and `orderSolver` in `@n-uf/placement/tiling`**: the split tree and the order layouts (`masterStack`, `columns`, `grid`) as solvers. `tilingDrag` runs on the first; its calls and results are as before, apart from the custom `key` fix below.
- **Added: `SplitOptions.net`** (`"floors"`, `"always"`, `"off"`): where the 5 % net applies.
- **Changed: a fold that folds nothing changes nothing.** The net is one policy with a `fold` and without. With a `fold` and no `floor` it was on, so passing a fold moved a hairline ratio (0.02 of 1000 px: 50 px, now 20) on a layout where nothing folded. Pass `net: "always"` for the old layout. A host that gives a `floor` sees no change.
- **Fixed: a tiling drag tells panes apart by `key` rather than `String(pane)`.** Object panes with a custom `key` now get their swap places.
- **Fixed: `layOutChange` and `layOutExpand` with `net: "always"` and no `floor` now apply the 5 % net consistently with layout and folding.**
- **Fixed: `splitNeed`, `splitLeast` and `dropFits` take `fold: undefined`** (options spread with no fold). A defined `fold` still throws.
- **Fixed: `paneRegionShapes` tiles the pane on every subset of sides.** On a pane narrower than the center's least the pixel grid could round the center past the pane's edge, and beside a band under 1 px the polygons parted from the regions `paneRegion` names. The drag's hit reads the same polygons.
- **Deprecated, removed in the next release:** `layoutSplit` (use `layoutSplitTree(…).panes`; until then it takes a `fold` instead of throwing), and in `@n-uf/placement/tiling` the names that are now in `@n-uf/placement/testing`: `tilingConformance`, `tilingHitConformance`, `tilingSubjects`, `TILING_PROPERTIES`, `TILING_HIT_PROPERTIES` and their types.
- **Added: a form's kind is any string, in `@n-uf/placement/stack`.** `StackFormKind` is now `KnownStackFormKind | (string & {})`, so a host names its own forms without a cast.
  - `FORM_KIND_TRAITS` (type `FormTraits`) is the one table of what each known kind stands for: `body`, `folded`, `compact`, `menu`, `ownCross`, `rail` and `panel`. A flag a form leaves out reads its kind's trait, and false for a kind the table doesn't list.
  - New flags `StackForm.rail` and `StackForm.panel`, read by `formRail` (default: the kind `rail`) and `formPanel` (default: `open`, `header` and `rail`). `fitStack` reads neither.
  - `formWraps(form)` says whether a form's words wrap: it has a `wrap` spec. The kind `wrap` alone doesn't make it one.
  - Forms of the known kinds are laid out as before. Code that switched over every `StackFormKind`, or used it as the key of a `Record`, now needs `KnownStackFormKind` or a default.
- **Fixed: a copied stack fit keeps its dividers' floors.** `dividers` works out how the length was shared from the input and the fit it is given, so a fit copied by `structuredClone`, read back from JSON or built by hand gives the same ranges as the original. Before, a copy lost the floor of an item held at its natural length.
- **Internal:** the stack's model and solver are split into smaller files. No other behavior change.

## 26.12.21

- **Added: start ratios from what each pane asks for (`naturalRatios`, `NaturalSize`, `NaturalRatiosOptions`) and the least length a tree works at (`splitLeast`), in `@n-uf/placement/tiling`.**
  - `naturalRatios(tree, area, { ...splitOptions, min, natural, grows? })` returns a ratio per split, as the map `TilingTree.ratios` takes, for a first layout or a reset. A split's room is claimed by need, then least size, then pin, then natural size, then spare; a claim that doesn't fit is met by the same share on both sides. Spare goes to the panes that grow, by their natural sizes, each up to its `max`, and to the others only where no growing pane can take it. Panes along one axis come out alike whatever the nesting.
  - The ordinary layout reads no natural size: laid out with the ratios under the same options (floors, the net, pins, caps, a `fold`), it draws the solve. Every existing layout, change and drag is byte for byte as before.
  - A split keeps its own ratio, with none in the map, where nothing under it asks along its axis, where a collapsed side, a pin, a master or no axis decides it, where it has no room past its gutter, or where it folds. A pinned split in a short room, where the layout reads the ratio, gets the one that shares the room by the needs.
  - `splitLeast(tree, axis, { ...splitOptions, min })` adds the panes' least sizes and the gutters along the axis and takes the larger side across it. A kept length counts as itself, a fixed length that is not kept as its pane's least size. It throws on a `fold`.

## 26.12.20

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.19

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.18

- **Added: per-pane maximum size caps (`MaxSize<K>`, `SplitOptions.max`, `SplitSide.max`, `SplitGeometry.caps`) in `@n-uf/placement/tiling`.**
  - `SplitOptions.max?: MaxSize<K>` (`(pane, tree) => Partial<Size> | undefined`, inherited by `FoldingSplitOptions`, `DropOptions`, `TilingChangeOptions`, and `TilingDragOptions`) caps panes along ratio-decided splits without creating holes or modifying stored split ratios. Non-positive, non-finite, or absent values mean uncapped (`Infinity`).
  - `decideSplit` keeps Steps 1–3 (`no-room`, `kept`, `fixed`) orthogonal above `max`; Step 4 raises each effective cap to at least `need` and `least`, bounds the 5 % safety net by the effective cap (and never enables the net without floors), clamps to `[max(nA, room − effCapB), min(room − nB, effCapA)]` when `effCapA + effCapB >= room`, and clamps to `[effCapA, room − effCapB]` when `effCapA + effCapB < room` (continuous, symmetric, zero-hole, exact fixed point, `step: "ratio"`, `divider: true`).
  - Nested splits aggregate caps by sum plus gutter along the axis and `Math.max` across it, with pinned children reporting their fixed length outward; `ratioFitExtent` accounts for capped 5 % nets so `splitNeed` stays exact; `SplitGeometry.caps` is `null` whenever both sides are uncapped, without `options.max`, or on master/unaxised splits.
  - `layOutChange` and `layOutExpand` pass caps into `aimedRatio` and skip writing ratios on splits whose host `decideSplit` is unchanged (preventing unaffected capped splits from ratcheting); `layoutSplitTree` with `fold` adds order-independent `chosenCap` (`fold.floor` beats `max`, spine flips move nothing outside the fold, no-fold fast path stays bit-exact); `tilingConformance` skips `swap-exchanges` when `options.max` is set.
- **Changed (breaking, types): `TilingTree.swap`, `TilingTree.beside` and `TilingTree.join` may return `null` to withhold a drag place, and `TilingRefusal` adds `{ code: "withheld" }`.** Returning `null` (pure and room-free; `TilingTree.release` stays `T`) refuses that place with `{ code: "withheld" }` strictly after `self`, `folded`, `missing`, `still` and `join` and before `normalize` and `fit`, while keeping its zone on the hit map so hovering reports `read.refused`, draws rest (`base` on `"base"`, `lift` on `"lift"`), suppresses marks and commits the lift tree on release. `{ kind: "home" }` is never withheld and `options.still` is unchanged. On a run neighbor, a change refused before layout or withheld produces no arrangement: a withheld `swap` keeps `homeBand` and leaves the far side live, a withheld facing `beside` stays as a refused side strip with no `homeBand`, and a withheld far `beside` stays as a refused side strip instead of merging into `swap`. Existing `TilingTree` implementations returning `T` remain assignable; direct callers of `ops.swap`, `ops.beside` or `ops.join` must narrow `null`, and exhaustive switches over `TilingRefusal["code"]` must handle `"withheld"`. `TILING_PROPERTIES` and `TILING_HIT_PROPERTIES` add `"withheld-refused"`.

## 26.12.17

- **Changed: the band of a run neighbor that faces the dragged pane reads home, not swap.** Its insert gives back the
  lift, so by the hit's own rule (a place whose result equals the lift is home) it is home: one place with the lift
  rect, a release there changes nothing, and no mark is drawn. The neighbor is now a strip, a swap rectangle with a
  home band at its facing end, and a strip; the strips keep their full length along the run, and the far side's strip
  stays with the swap. The home band is the pane's edge band on that side, never more than a quarter of the pane along
  the run, so the swap keeps at least three quarters of a neighbor whose both sides along the run are gone. A tab group
  next to the dragged pane reads home on the side facing it and keeps its other regions. A pane nudged a few pixels
  past the edge it shares with its neighbor no longer swaps the two. No option: it replaces the earlier rule for every
  host. `tilingHitConformance` adds the property `neighbor-facing-band`; its result type is unchanged.

## 26.12.16

- **Added (breaking for a host that opened panes through `layOutChange`): `layOutExpand(tree, collapsed, options)`**,
  `TilingExpand` and `TilingCollapsed`. An expand draws the layout as stored, with the pane open: what a window of this
  size shows had the pane never been collapsed. It takes nothing from another pane and writes nothing; the pane is
  reported in `short` where that leaves it under its least size. The exception, the only place an expand takes or
  writes: where the stored layout gives the pane no more than it holds collapsed along its fold, the expand opens it
  at its least size as far as other panes can spare (each keeps its least size, or what the stored layout gives it
  where that is less), on a change's solve, and writes the ratios that do so. Room comes from the nearest first, along
  the pane's fold only: at each split whose ratio is read, the side holding the pane is raised to what its line needs
  and never cut, and the other side gives down to what it is owed and never grows; the panes that share its row or
  column grow with it. Other panes can move more than the opening needs where a split a fixed length decides hands the
  pane's line more than it can take (1 of 362 opened expands measured, 2 panes 31 px). Where nothing can
  be spared it is `refused` and the pane stays collapsed. A refusal is all or nothing: where any opening pane in the
  call is left at what it holds collapsed, nothing of the result is applied, every pane stays collapsed and `short` is
  null. A pane opened under its least size is drawn and named in `short`; an opened pane never ends above its least
  size along its fold, whatever its pin asks. `collapsed` holds only the opening panes, each with the axis
  it is folded along and its length there; no other pane's layout before the expand is read. A host opening a pane
  through `layOutChange` (the pane passed `first`) now calls `layOutExpand`. In seeded hosts with dividers set
  anywhere (measured at the time of the change), the stored layout leaves the opening pane at its bar or less in 396
  of 3,346 expands under 28 px floors; the exception opens all 246 a search over the change's solve finds room for,
  and 1 more it does not, refuses the other 149, and lands the pane at 28.2 to 179 px (99 at its least size,
  147 under it, none above it). In a shape of 96 px panes it opens 115 of 184 (40 at the least size, 75 under it,
  none above) and refuses 69.
- **Changed (breaking): a short room reads the ratio.** Where a split's room is under what its two sides need, the
  split is laid out by clamping its ratio, `clamp(room · ratio − gap / 2, room − need of b, need of a)`, for every
  caller and every split, pinned or not, with or without `min`. Before this release a short room was shared in
  proportion to the needs, whatever the ratio. A stored ratio in a short room now draws differently: in the tiling
  sweeps at 560×420 (measured at the time of the change), 73 of 150 layouts have a short room and all of them move. Outside a short room, a caller that
  passes no `min` gets the same layout as before, to the pixel. `SplitStep` `"squeezed"` keeps its name and now
  means a short room.
- **Changed (breaking): a pin gives way to its sibling's least size.** With `min(pane, tree)` in the split options, a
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
  where none of its ratios does, the change is refused. A pane is under a size in one way only: the refusal of a
  drop, the `short` report and the laws' tests read it with the same comparison (1e-6 px). Opening a collapsed pane is
  no longer a change of this kind: it is `layOutExpand`.
- **Added: `min?: LeastSize` on `SplitOptions` and `least?: number` on `SplitSide`.** `LeastSize` moved to the
  layout module and is still exported from `@n-uf/placement/tiling`; `leastOf` is internal.
- In the drag sweeps with `min` (measured at the time of the change), refusals drop: at 900×650, from 552/1686/114 to 122/834/61 (first, second and third
  pane), and the refusals owed to a short room go from 430/860/53 to none.
- **Changed: `LeastSize<K>` is `(pane, tree) => Size`.** `min` is asked for the tree being laid out (the split tree a
  layout, a change or an expand lays out, its root), each pane once per tree within one call. A pane is owed its least
  size in that tree, or its size before the change where that is smaller. A host whose least sizes do not depend on
  place keeps its `(pane) => Size` and ignores the argument; nothing breaks. `SplitOptions.min`, `DropOptions.min`,
  `TilingDragOptions.min` and `TilingChangeOptions.min` (so `tilingDrag`, `layOutChange` and `layOutExpand`) pass the
  tree. `DropFitsOptions.min` is `(pane) => Size`: `dropFits` lays out no tree, so the host answers for its own
  projection.

## 26.12.15

- **Changed (breaking): a least size per pane.** `min` on `tilingDrag` (`DropOptions`) and `dropFits`
  (`DropFitsOptions`) is now `min(pane): Size` (`LeastSize`), read in both dimensions for every pane, in place of one
  number for all. To keep the old behavior, pass `min: () => ({ width: n, height: n })`.
- **Changed (breaking): a drop breaks no pane, and the panes around give way.** A tiling drag judges every pane drawn
  open in the layout a change makes, not only the dragged pane and its target. A pane is owed its least size, or in a
  dimension its size at the lift where that is smaller, so a small window that already squeezes every pane refuses
  nothing that makes no pane smaller. Before refusing, the change is solved with what each pane is owed as its floor:
  the splits on the way up give way, a pinned pane does not, and the ratios of that solve are written into the tree
  the release commits. Where the ordinary layout already gives every pane its due, nothing is written and nothing
  moves. The refusal is `fit` with `{ pane, dimension, needs, gets }` (`TilingFit`), naming the dragged pane first,
  then the target, then the tree's order.
- In an area too small for its panes' least sizes, some swaps and joins that were accepted are now refused, naming the pane that would be squeezed.
- **Removed (breaking): the `room-along` and `room-across` refusals.** A drag no longer judges the room on the target's
  rect before the change: a drop onto a small pane is accepted where the panes around can give it room, and refused
  `fit` where they cannot.
- **Removed (breaking): `canDropOnPane`, `canSplitPane` and `SplitRoomOptions`.** They judged the room on the target's
  own rect, which a drag no longer does, and nothing outside this package called them. To judge a change, use
  `layOutChange` (or `tilingDrag`'s `after`); `dropFits` stays, the fit rule of two panes for a host's own projected
  layout.
- **Added: `layOutChange(tree, before, options, judged?)`**, the layout and verdict of any change to a tiling tree (a
  drop, opening a collapsed pane): the tree to commit, its layout, and `short`, the first pane left under what it is
  owed, or null. The drag's changes are this function, so a host's own change gets the same verdict.
- **Added (breaking for adapters): `TilingTree.ratios(tree, ratios)`**, which writes the ratios a change gave way to
  into the host's tree. `splitTreeOps` has it.

## 26.12.14

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.13

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.12

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.11

- **Added:** `TilingHitOptions.start`. A hit made at a pickup starts at home: make it with `start: "home"`. A hit made
  in mid-drag starts from nothing held. With `"home"` the drag's one hold holds home before its first step, so the
  first read is the read from home at that point (on the base basis a strip is read from the lift, the frame drawn at
  home). With no home (`hit.home` is null) it starts from nothing held, as when the option is left out. The option
  counts on the drag's first `hit(basis)` call, as every hit option does. The start applies once, to the first step;
  the pure `hold(state, point)` does not read it.
- **Added:** `TilingHit.cap`, the cap the hit resolved (`TilingHitOptions.cap`, default 0.25, never below 0), read-only,
  beside the edge measure it resolved (`intent.tuning.band`).
- **Changed (breaking in behavior, not in types):** strips are read from the frame on screen; places from the basis's
  map. Before: "Off that frame's rails the hold is the basis's map (its own rails take no place)", so on the base basis a
  rail of the base let any hold go, also where the frame on screen (the lift at home, `after(held)` for a place) paints
  no strip there: a press on home over a strip of the base that the lift does not paint let home go. Now: "Off that
  frame's rails the hold is the basis's map (the rails that take no place are those of the frame drawn for the hold)".
  A rail of the base the frame does not paint plays no part: a hold inside its own keep stays, and the place is the
  map's, so such a press stays home. A painted strip keeps the hold and is named, as before; with nothing held the frame
  is the base, so its strips still take no drop, and `placeAt(point)` still gives null on them. The lift basis is
  unchanged. Only a host with folds (`TilingDragOptions.fold`) can see this.
- **Changed:** the zone map under `placeAt`, `hold` and `read` reads no rail; only the frame drawn for the hold does.
  So `read(frame, point).refused` follows the same rule: at a point on a rail of the base that the frame drawn for the
  hold does not paint, a read that holds nothing names the refused place under the pointer in `refused`, as anywhere
  off a painted strip (before, it was null on every rail of the base).

## 26.12.10

- **Changed (breaking in behavior, not in types):** under a fold, on the base basis, a pane you see folded takes no
  drop: the hold does not change to a place of a pane drawn as a strip at the lift and in the frame drawn for the hold,
  unless it already holds a place of that pane; there the hold and its frame stay. Before, a pointer on its way to a
  strip took a place of that pane a few px early, and its preview moved the strip away. The place below such a pane is
  no longer reached from home; it still is with nothing held, or once the pane is drawn open.
- **Changed:** the hit conformance's `hold-measures` no longer counts a kept place as past both measures where the
  map's place names a pane drawn as a strip at the lift and in the kept place's frame.

## 26.12.9

- **Changed (breaking in behavior, not in types):** under a fold, the hit on the base basis reads a strip from the
  frame on screen, and the strip moves nothing. That frame follows the hold: the base with nothing held, the lift at
  home, `after(held)` for a held place. Over a rail of it, `hold(state, point)` gives `state` back and `read.folded`
  names the pane painted there, so home stays home (a release puts the pane back), a held place stays held (a release
  commits it as previewed) and nothing stays nothing. Before, only the base's rails took no drop: a strip painted at
  home or in a preview, over a pane the base opens (releasing the held pane can open a pane folded beside it, or move
  a rail), offered a drop there. The lift basis is unchanged: over its rails nothing is held. Off the strips of the
  frame on screen, the hold is the basis's zone map as before: on the base basis the open panes are tested against the
  base while another frame may be painted. Without `fold`, nothing changes.
- **Changed:** `TilingDragOptions.railOffset` is asked at every read with the folds of the frame drawn for the hold
  (before: the lift's alone, and on the base basis never), with the fold heading the rail and its index in that
  frame's `folds`. A host whose frames differ keys each rail by its fold's `id` (a fold with no `id` has no key that
  stays the same across frames), and passes the hold whose frame is painted. `hit.foldedAt(point)` keeps its shape: it answers with nothing held (the base on the base basis, now at the
  host's offsets), and is pure; during a drag the strip under the pointer is `read(...).folded`.
- **Changed:** the hit conformance's `spine-no-place` is checked per hold and the frame drawn for it: over that frame's
  rails the read names the painted pane, the frame stays, a second step changes nothing, a release gives what the
  frame shows, and with nothing held there is no place. A host adapter that passed it before may now report a strip
  painted at home or in a preview that offered a place.

## 26.12.8

- **Changed:** `tilingDrag`, `tilingConformance` and `tilingHitConformance` take a `fold` key; in 26.12.7 they threw
  on one. `layoutSplit`, `splitNeed`, `canDropOnPane`, `canSplitPane` and `dropFits` still throw when their options
  hold a `fold` key ("use layoutSplitTree").
- **Added:** the drag over a folding split tree. `tilingDrag(tree, subject, { ...options, fold })` lays the lift, the
  base and every `after` out with `layoutSplitTree` and the fold, each with its own order: the lift with `fold.order`
  (the host's), the base with the panes open at the lift first (a tab torn out of a stack leaves its stack mates in
  its place), a change with the subject first, then those. For
  consumers: pass the `fold` you draw with, draw what the drag gives, and when a release commits `after.tree`, store
  `after.order` with it in the same step, so the next frame draws the layout the preview showed. A pane the base folds
  is refused `folded`; a pane open at the lift that the base folds keeps its target on the lift basis with every place
  refused. Under a fold there is no room rule (`room-along`, `room-across`): an accepted place lands the subject open
  and at least `min`, and the pane it was dropped on may fold. A subject folded at the lift (a pane carried in) has its
  spine segment as its lift rect and no `home`. `dropFits` takes `folded`, the panes a folding layout folds (an `at`
  among them is not judged); `canSplitPane` and `dropFits` read no fold (under a fold the drag has no room rule).
  Without `fold`, the drag gives what it gave.
- **Added:** `TilingLaidOut.order`, `.spines` and `.folds`, `TilingAfter.opened` and `.closed` (the panes a change
  opens and folds against the lift), `DropFitsOptions.folded`; `TilingDragOptions` takes `fold`
  (`FoldingSplitOptions`). All empty or absent without a fold.
- **Changed (breaking, types):** `TilingRefusal` has a new code, `folded`, so an exhaustive `switch` over refusal codes
  stops compiling until it handles it, whether or not the host passes a fold. `TilingLaidOut` and `TilingAfter` have
  new required fields (`order`, `spines`, `folds`; `opened`, `closed`), so code that builds one itself (a test double)
  must add them: `order: [], spines: new Map(), folds: []`, `opened: [], closed: []`.
- **Added:** the hit over a folding split tree. Every point of a rail's box takes no place and holds nothing;
  `TilingHitRead.folded` and `hit.foldedAt(point)` (`TilingFolded`, `{ rail, pane }`) give the rail under the pointer
  and the pane painted there, null in a gap. `tilingConformance` and `tilingHitConformance` take a fold, with new
  properties `folded-refused`, `spine-no-place` and `named-case-refused`. For consumers: pass the same `fold` to the
  conformance runs as to the drag.
- **Added:** the strip option. `SplitFold.segmentFloor`, a spine segment's least length: the floor used is the smaller
  of it and the rail box's length, and on a rail whose shortest segment would fall under it every segment is that
  long, so the rail's content may run past its box; it moves nothing but segments. `SplitFoldGeometry.railContentLength`,
  the rail's content length. `paintedSpines(layout, railOffset?)` (with `RailOffset` and `FoldedLayout`), each segment
  as painted at the host's offsets, cut to its rail's box. `TilingDragOptions.railOffset`, the host's offset per rail,
  read by the hit at every read. For consumers: `spines` are content positions; where a rail's content runs past its
  box, draw `paintedSpines` and pass the same offsets to the drag.
- **Changed (breaking, types):** `SplitFoldGeometry` has a new required field, `railContentLength`, `TilingHitRead`
  a new required field, `folded`, and `TilingHit` a new method, `foldedAt(point)`, so code that builds one itself (a
  test double) must add them (`railContentLength`: the rail's length along its edge; `folded: null`;
  `foldedAt: () => null`). `TILING_PROPERTIES` and
  `TILING_HIT_PROPERTIES` have new names, so a host that keys a table by them sees the new rows.

## 26.12.7

- **Added:** a folding split tree. `layoutSplitTree(tree, area, { ...options, fold })` folds a split that cannot keep
  its panes on their fold floors: one side stays open, the other is drawn as a spine on the edge where it sits.
  `fold` (`SplitFold`) holds each pane's fold floor, the spine's thickness, the order of panes to keep open, and
  optionally `targetOrder` and `weight`. The layout's new `spines` give each folded pane's segment of its spine and
  `folds` each folded split (`SplitFoldGeometry`); a kept split's `needs` are the pair the fold chose. What folds
  depends on the tree, the area and the host's answers only, never on the order. Every split outside a master split
  needs an `axis` with `fold`. For consumers: lay out with `fold` and draw `panes` and `spines`; without `fold`,
  nothing changes. A folded pane that shows nothing (weight 0) stays in its fold's `panes` with no segment in
  `spines`. A repeated split `id` does not turn folding off. Where nothing folds, the layout equals the one without
  the fold only on the same `options.floor`: with `fold`, a kept split's net is on where there is no `floor`. See
  docs/decisions/0023-a-folding-split-tree-has-one-layout.md.
- **Added:** `SplitLayout.spines` and `SplitLayout.folds`, empty without `fold`; `FoldingSplitOptions`, the options
  `layoutSplitTree` takes.
- **Changed (breaking, types):** `SplitLayout` has two new required fields, `spines` and `folds`, so code that builds
  a `SplitLayout` itself (a test double, a host's own layout) must add them: `spines: new Map(), folds: []`.
- **Changed (breaking, behavior):** `layoutSplit`, `splitNeed`, `canDropOnPane`, `canSplitPane`, `dropFits`,
  `tilingDrag`, `tilingConformance` and `tilingHitConformance` throw when their options hold a `fold` key ("use
  layoutSplitTree"), so a fold is never ignored in silence: the drag and its rules do not read spines yet.

## 26.12.6

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.5

- **Fixed:** growing back brings an item out of the » into a form too wide across. Giving way keeps an item's last
  drawn form when it is wider than the stack's cross size (its `cross.min` over it) and its next form is the », but
  growing back refused that form, so the item stayed in the » with room to spare. Growing back now refuses only a form
  the way down would step out of across, so it is the exact reverse of giving way here too.

## 26.12.4

- **Changed (breaking):** a form pinned by adding 1000 to its rank moves that pin to `level` (`StackForm.level`, a
  whole number 0 or more). Such a form still orders the same on a bar, but in a column drawn as a rail it now counts as
  a rank of 1000 or more, so panel tiles go into the » after it steps, not before. The give-way order reads the level
  first, then the rank, everywhere: giving way, a batch into the » (which never takes a step into a higher level while
  a lower one is open), growing back and the squeeze, so a priority can no longer carry a step past a pin.
  `controlLadder`'s `keep` now sets `level` on the partial folds, `fold`, `menu` and the column's menu, and its ranks
  are the same at every `keep`. `RANK_LEVEL` is removed. A rank may be any finite number, negative included, and ranks
  are relative. See docs/decisions/0021-a-pin-is-a-forms-level.md.
- **Changed (breaking, behavior):** a bar with a growing title and a pinned group now shrinks the title before the
  pinned group hides a control. While a title holds its natural length, steps are taken only at the lowest open level,
  the title's shrink counted at its own level, so a title given a level shrinks after every step of a lower level,
  whatever its kind; the pinned group's tier steps (level 0) still shorten its controls before the title shrinks.
  Before, the pinned group's partial folds, being `row` steps, were taken while the title kept its natural length.
- **Added:** `formLevel` and `formRank`, the one reading of a form's level (a whole number, 0 or more; anything else
  0) and rank (any finite number; anything else 0).
- **Added:** `StackStep.held`, set on a stack with a growing fixed item (a title): whether it still held its natural
  length when the step was taken. A history without it (from an older version) is read by each step's kind: a step to
  a form of the same kind was taken while the title held.
- **Fixed:** growing back beside a title is the exact reverse of giving way. A step taken after the title shrank came
  back only with the title at its natural length, so growth could stall, and a step into the » that opened only after
  the title shrank could leave items in the » with room to spare. Each step now comes back under the hold it was taken
  with, and a fit whose history has a step taken after the title's shrink starts with the title shrunk, as a fresh fit
  has it.
- **Fixed:** a batch into the » of a lower level than a title's now comes before the title shrinks, like every other
  step of a lower level.

## 26.12.3

- **Changed (breaking, behavior):** `decideSplit` and `layoutSplit`: a fixed length that is not kept is now held
  between the two needs, `min(max(length, own need), room − need of its sibling)`. Before, a fixed length under its
  side's need was taken as it is, so a split node pinned shorter than its panes' need was drawn at the pin with its
  panes squeezed at any size; it now lands at that need. Where the two needs don't fit, both sides are squeezed in
  proportion to their needs, whatever the length (before, a fixed side's need in the squeeze was capped at its length).
  A kept length is still exact, and a length across a split is unchanged. A host that wants a length under a pane's
  floor honoured reports the pane's floor as at most that length. `splitNeed` keeps only the kept and across
  exceptions. See docs/decisions/0019-a-fixed-length-is-honoured-between-the-needs.md.

## 26.12.2

- **Added: `RANK_LEVEL`** (`@n-uf/placement/stack`, 1000), the rank a pin (`keep`) adds per level to a group's later
  forms in `controlLadder`. A caller that ranks its own forms reads a rank within its level as `rank % RANK_LEVEL`.

## 26.12.1

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.12.0

- **Changed (breaking, behavior):** `fitStack`: a stack that doesn't fit (the `overflow` note) is now drawn inside its length, so a drawn size can be
  under its form's `main.min`: the item is *squeezed*. The length the stack lacks (the note's `over`) comes off in one
  order:
  1. the fixed items whose form grows (such as a title), in proportion to their `main.min`;
  2. the other fixed items, one at a time, in the give-way order: the lowest `rank` of the form each is in first, then
     unkept before `kept`, then the item used longest ago, then the later in the stack;
  3. the items that take steps (movable ones, and fixed ones with `stepping`), the growing ones first, then the others
     one at a time in the same order (of two alike in rank and `kept`, the one used longer ago is at 0 before the
     other yields).

  The gaps and padding keep their sizes, and the » entry stays whole at the end, before the end padding. Before, every
  drawn item kept its `main.min`, and the last items and the » entry ran past the end of the stack. Forms, notes, `need`
  and every fit without `overflow` are unchanged. **A host must now clip or ellipsize each item to its rect**, since a
  squeezed rect is shorter than the item's content.
- `fitStack`: a stack shorter than its padding, gaps and » entry together (its items then all at 0) gives up the gaps
  first, then the padding. The entry is cut to the length only when the length is under the entry's own size.
- `resizeBetween` and `resetBetween` leave a squeezed stack as it is: they return the same object and write no length.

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

## 26.11.64

- Root: `distance(r, p)`, how far a point lies from a rect (0 inside or on its edge, else the straight line to its
  nearest point), and `nearestWithin(rects, p, reach)`, the key of the rect nearest a point within `reach` px of its
  nearest edge, or null. A rect holding the point wins; equal distances (within `EPS`) go to the first in the map's
  order; a `reach` under 0 or NaN is a plain hit test; a point with a non-finite coordinate picks nothing. For hit
  bands around thin controls, such as a touch target around a rail.

## 26.11.63

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.11.62

- **The tiling drag's internal maps name their types explicitly.** The maps that remember each held place's result were
  created with a plain `new Map()`, whose own type is `Map<any, any>`; each is now created as `Map<K, TilingAfter<T, K>>`.
  Nothing a consumer sees changes: the built code and the types are as they were.

## 26.11.61

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.11.60

No changes in `@n-uf/placement`. Released in step with `@n-uf/motion` and `@n-uf/docking`, which share the version.

## 26.11.59

- **Added: `tilingDrag(...).hit(basis)` in `./tiling`, which place the pointer is over in a tiling drag.** Ask for it at
  the lift, with `"lift"` (the layout at the lift, the dragged pane's slot open: a host that draws a mark over it) or
  `"base"` (the tree with the dragged pane released: a host that draws the landed layout); it is remembered per drag and
  basis, like `after`, so a second call gives the same hit and its hold. It builds one zone map that does not change
  during the drag, so what a frame draws never moves what the pointer is over. A host needs no motion for it:
  `hit.placeAt(point)` is the place id at a point, `hit.heldOf(id)` the place it names, and `hit.hold(state, point)` the
  pure step of the hold. For a host on `@n-uf/motion/drag` it gives the targets in its shape (one per pane, one per
  pane part, and home), the intent's options (`hit.intent`, with no home: `createDragIntent({ ...hit.intent })` is the
  wiring), and a reader: `hit.read(frame, point)` gives `{ held, refused, mark }` (a mark of the held place's kind:
  `beside`, `swap` or `join`), `hit.drawn(read)` what a frame draws and `hit.release(read)` what a release commits. A
  place exists when `after(place).refusal` is null; a refused zone holds nothing and falls to the zone beneath it. One
  hold rule keeps the held place: until the pointer is 6 px past the edge of the part of its zone that shows (home wins
  over what lies beneath it), and inside one pane until it is 24 px from where the place was taken (`TilingHold.from`),
  each at most a quarter of the zone (`TILING_HIT_DEFAULTS`; `edge`, `travel` and `cap` are options, and `regions`
  takes the five region options the hit reads, `TilingHitRegions`). A place that gives back the arrangement at the lift
  counts as home. New API only: nothing that exists changes.
- **Added: a side of a pane takes an insert only for a new arrangement.** For the pane next to the dragged one in the same
  run (whole children of one run, with the same bounds across it), the side that gives back the lift's order and the side
  that repeats the swap are gone, and their strips belong to the center: it is a strip, one swap rectangle and a strip,
  each the full length of the pane along the run, the swap 0.56 across it (the hit's option `neighborSwap`). A tab group
  next to the dragged pane loses only the side facing it. Every other pane keeps its five regions. Two 2×2 grids that
  look alike differ: built as two columns, the pane below the dragged one is swap-only; built as two rows, it is not.
- **Added: `TilingTree.parts(tree, pane, rect)`** (optional) for the parts of a pane that take a join (`TilingPart`: a
  title bar, a tab strip with its slots), and `splitTreeOps({ bar, tab })` as the reference. A host that leaves it out
  has no join under the pointer.
- **Added: `tilingHitConformance(trees, options)`** with the properties of `TILING_HIT_PROPERTIES` (a fixed map, the
  zone rule, stillness, the hold's measures, one pass, existence, lift equals home, shown under the pointer, shown equals
  landed, sides only for a new arrangement, convex zones, a map room does not move), run on a host's own adapter, with
  the rows that are counted and not failed (`swapsBeside`, `insertsMoveOthers`, `insertsMoveOthersBeside`).
- **Added: `paneRegionShapes(rect, options)`** (the five regions as convex polygons) and the option `sides` of
  `paneRegion` (which sides exist; a side left out gives its whole strip to the center). Without `sides`, every region
  and place is as before.

## 26.11.58

- **Added: `tilingDrag` in `./tiling`, the layout half of a tiling drag.** `tilingDrag(tree, subject, { ops, area, min, ...splitOptions, still? })`
  works over a `TilingTree` adapter (the host's own tree and changes; geometry from its `split(tree)`, laid out with
  `layoutSplitTree`) and gives the lift and base layouts (the base is the tree with the subject released), `home` (the
  gap the release leaves: the subject's lift rect, or null for a member torn out of a stack that stays drawn), and
  `after(held)` for home, a swap, a side or a join: the tree a release commits, its layout, the landing, the panes it
  moves, or a refusal code (`self`, `still`, `missing`, `join`, `room-along`, `room-across`, `fit`). What a frame holding
  a place draws is what its release commits. `beside` and `join` act on the released tree, `swap` on the tree with the
  subject still in it, so a swap's partner lands in the subject's old place; home commits the lift tree itself, never
  normalized. `splitTreeOps` is the reference adapter over `StackedSplit` (a `Split` with stacks), and
  `tilingConformance` runs the drag's properties on any adapter. New API only: no existing output changes.

## 26.11.57

- **Added: `Side` and `Axis` in the root.** `Side` is `"top" | "right" | "bottom" | "left"` and `Axis` is `"x" | "y"`, the
  two words every entry and `@n-uf/docking` share. `EdgeBand.side`, `MasterOptions.side`, `PaneRegion`, `PANE_SIDES`,
  `canSplitPane`, `DropFitsOptions.side` and `splitPane` take `Side`; a split's `axis` and the `axis` argument of
  `SplitOptions`' `fixed`, `fixedAcross` and `floor` are `Axis`. The values are the same strings as before: no layout,
  place or id changes.
- **Removed (breaking): `BandSide` (`./stack`) and `PaneSide` (`./tiling`).** Both were `Side` under another name. A host
  that imported either imports `Side` from `@n-uf/placement` instead (one-line rename; the type is the same set).

## 26.11.56

- `./stack`, **added: `fitFloat(want, stage, avoid, { stay: true })`** (`FloatFitOptions`): the float is only moved
  inside the stage, never beside what it covers; `covers` lists every `avoid` rect it covers there and `snapped` is
  false. For a float a person left over content on purpose. Without the option every fit is as before.
- `./stack`, **added: `StackItem.stepping`**, a fixed item that still takes steps (a page readout with a ladder of its
  own): it keeps its reserved place (`stackGaps` still refuses every gap for it) but steps through its forms and into
  the » menu, gives way and grows back like a movable item with the same forms, `used` and `kept`, and never holds for
  the title rule. `itemSteps(item)` is the one reading (not `fixed`, or `stepping`). A drop beside it may step it, never
  squeeze it under its form's `main.min`. Plain `fixed` is unchanged.
- `./stack`, **added: the form flags `menu`, `ownCross` and `stepGroup`** (`formMenu`, `formOwnCross`, `formStepGroup`):
  the solver reads a form's kind only through them. `menu` is a form with no room of its own (default the kind `menu`),
  `ownCross` a form drawn at its own size across under the stack's `ownCross` (default the group kinds), `stepGroup` the
  variants a growing title's hold lets come first (default the kind). Each defaults from the kind, so a host that sets
  none sees no change.
- **Removed (breaking): `pickRank` and `REFUSAL_RANK`.** `@n-uf/motion/drag` owns the pick's rank (it is the one that picks:
  `targetAt`); placement read it nowhere itself. A host that imported them from here imports them from
  `@n-uf/motion/drag` (the same values: a refusal ranks 2.5, a target its priority). `Target` is unchanged, and its
  `refuse` field still marks a refusal.
- Breaking: **the root `Target` shrinks to a shape of places.** It is now `id`, `priority`, `hit`, `hits`, `slot`, `label`,
  `free`, `refuse` and `bounds`, and carries no time and no timing. Five fields leave it, each now on `@n-uf/docking`'s
  `DockDrop` (and, as before, on `@n-uf/motion/drag`'s `DragTarget`, which is the shape a drag intent reads):
  `arm: "dwell"` (spring-loaded), `armedHit` (its zone once armed), `opensRoom` (its room opens as it shows), `roomHold`
  (ms) and `roomHit` (the zone it holds once its room is open). A host that built a root `Target` with one of them types
  it as a `DragTarget` (or a `DockDrop`) instead; `paneTargets`, `orderTargets` and `stackGaps` never set them. No
  behavior changes: every target, drop, landing frame and fit is as before.
- `./tiling`, **faster: `layoutSplit` and `layoutSplitTree`**, with the same outputs. A pane's rect and a split's box are
  now made once instead of copied, a divider is built only for a split with an `id`, and `layoutSplit` builds no split
  geometry at all (it used to build it for every split with an `id` and drop it). With no named splits, at 100 panes a
  layout takes about 4 µs against 7 µs, about 1.1x a hand-written layout that fills a map of rects. With every split
  named, `layoutSplitTree` still builds the geometry and takes about 7 µs against 10 µs (about 1.8x); `layoutSplit` on
  the same tree takes about 5 µs. No option was added: a host that needs only pane rects calls `layoutSplit`. `pnpm
  --filter @n-uf/placement bench` times it.

## 26.11.55

- `./tiling`, **added: canSplitPane, dropFits, paneRegion's paneCenter option, master clamps, Rect**, for a host with its own
  projected layout. `canSplitPane(target, side, { min, gap?, handle? })` is the room rule (along the split `2 * min`
  plus the gutter, across it `min`, for the rect of a pane) and `dropFits(projected, dragged, at, area, { min, side })`
  the fit rule (both panes at least `min` in a layout the host already projected) (`SplitRoomOptions`,
  `DropFitsOptions`); `canDropOnPane` is now exactly the two in turn, with the same verdicts and reasons.
  `paneRegion` takes a center the host measured as `options.paneCenter` (a `PaneCenter`), the same region for the same
  center. `masterRatio` and `masterCount`, the clamps `masterStack` applies, and the `Rect` type (the root's) are
  exported.
- `./tiling`, **behavior change: the gap rule**. A split of extent `W` at ratio `r` with a gutter `g` now puts the
  middle of the gutter at `W * r`: the first side is `max(0, W * r - g / 2)` long, the second starts at
  `start + W * r + g / 2` and is `max(0, W * (1 - r) - g / 2)` long. It replaces `(W - g) * r`. At ratio 0.5 both rules
  agree (to the last bits), at any other ratio a split with a gap lays out differently. The promise that the second
  side never starts past the rect's end goes: no size is ever negative, and a split with no room may start its second
  side up to half a gutter past the end. Order layouts (`columns`, `grid`) keep their rule.
- `./tiling`, **fixed: a ratio or gap that is not finite**. A NaN or infinite `ratio` gave NaN rects; it is now 0.5.
  A NaN `gap` did too; `layoutSplit` now treats a negative or non-finite `gap` (and `handle`) as 0.
- `./tiling`, **`masterStack` count and side**: `count` (rounded, within 1 to n, default 1) and `side` (`"left"` by
  default, `"right"`, `"top"`, `"bottom"`). Left and right make the areas columns of stacked panes, top and bottom
  rows of panes side by side, right and bottom put the stack first in space, and with no stack the panes fill the area
  along the side's cross axis. Its `ratio` is now clamped to 0.05..0.95 (not finite: 0.5), and a negative or non-finite
  `gap` is 0. With the defaults the rects are the earlier ones, to the last bits of the stack's width. The two live in
  `MasterOptions`; the order layouts and `orderTargets` take `OrderOptions` (`TileOptions` and `MasterOptions`), and a
  split tree's options do not accept them.
- `./tiling`, **gutters, split ids and `layoutSplitTree`**: `TileOptions.handle` (px, default 0) is the extra room a
  split's divider takes beside the gap, so a split's gutter is its gap plus the handle. A split may carry its own
  `gap` (the handle stays global) and an `id`. `layoutSplitTree(tree, area, options)` gives `{ panes, splits }`, and for
  each split with an `id` its `rect`, `axis`, `ratio` in effect and `divider` (`SplitLayout`, `SplitGeometry`);
  `layoutSplit` is its `panes`.
- `./tiling`, **master splits**: a split with `master: { count?, side? }` lays its subtree out flat, its panes in
  order through `masterStack` by its ratio and gap (never the handle). The splits under it are not laid out or
  reported.
- `./tiling`, **floors and fixed lengths**: the layout options `floor(child, axis, split)` (`{ min, net? }`, the least
  length along the split; the ratio is clamped to keep it within 0.05..0.95 unless a side says `net: false`, and is
  0.5 where both floors cannot fit), `fixed(child, axis)` (`{ length, keep? }`, a length along the split: the first
  that fits takes it and the other side fills the rest; with `keep` on both, each keeps its own) and
  `fixedAcross(child, axis)` (a length across the split) (`SplitOptions`, `MinLength`, `FixedLength`). With none of
  them a layout is as before.
- `./tiling`, **`canDropOnPane(tree, dragged, at, region, area, options)`**: `{ ok, reason? }` whether a drop leaves
  room: a side needs `2 * min` plus the gutter along the split and `min` across, in the layout without the dragged
  pane, and both panes at least `min` wide and high in the layout the drop makes (`DropOptions`, `DropVerdict`).
- `./tiling`, **`neighbor(rects, from, direction)`**: the nearest pane in a direction from a map of rects, by the
  distance between centers (a candidate's center strictly on that side; the lowest score wins, ties to the first)
  (`Direction`).
- `./stack`, **asked lengths and dividers**: `StackItem.lengths` (`{ column?, row? }`, px along the stack, per axis) is read
  in place of the `main.natural` of a growing form, the least staying its `main.min`, and `dividers(input, fit)`,
  `resizeBetween`, `resetBetween` and `resetLengths` trade length between the nearest open growing items (a collapsed
  item between two open ones gives one divider, on its far edge; `StackDivider`, `StackLengths`). Additive: a stack that
  declares no length is laid out exactly as before.
- `./stack`, **a divider drag writes the pair's lengths only, in ask units**: `resizeBetween` writes `lengths` for the
  two items of the dragged pair and for no other item, so a bystander moved to another stack is laid out as an item nobody
  resized. A length in `lengths` is in ask units, not drawn px; with room to spare a drawn size is the ask times the shared scale, or
  its least when that is more, so the pair's ask is its drawn size over that scale (short of room,
  `least + (drawn - least) / share`), which leaves the scale and every other drawn size as they were. A collapsed item no
  longer gets a length from a drag of its neighbors: reopened, it keeps its proportion unless an end of the pair is held
  at its least (its ask under the least and its share of the column too); then it gives up that end's excess in
  proportion. An item nobody sized asks its natural, so when that changes it re-shares the column with the sized ones,
  which keep their proportion to one another, not their px. `resetBetween` writes the pair only, too. An end dragged to its
  least asks `least / scale`, under its least, and is still drawn at it.
- `./stack`, **behavior change: a length under its least now reads as a weight with room**. The least is a floor on the
  drawn size, not on the ask: with room to spare, an item whose share of the length (its ask times the scale) would be
  under its least is drawn at its least and the others share the rest in proportion to their asks. Before, a length under
  the least was read as the least. Short of room an ask under the least still reads as the least. A length of 0 (or under
  `EPS`) is no length: the item asks its natural, so an item a stored state holds at 0 (dragged fully shut when its least
  is 0) opens at its natural when that state is read again. A stack that declares no length, or none under its least, is laid out
  exactly as before.
- Docs only: **the design page names the three places the solver reads a form's `kind`** (`menu`, the group kinds for
  `ownCross`, and kind equality under `previous`), says the root's `Target` carries the docking model's drag fields as
  plain data, and says `fitFloat` finds a clear place unless its search is capped (`FloatFit.searchCapped`). No
  behavior, type or export change.

## 26.11.54

Breaking. Placement is the general layer: one edge, one area, one popup. The window's docking model leaves for its own
package, `@n-uf/docking`, and the replaced entries and deprecated parts go. Behavior is unchanged: every layout, target
and lane is the same for the same input.

Host notes: a host that imports `@n-uf/placement/scene` or `/scene/cases` moves to `@n-uf/docking` and
`@n-uf/docking/testing` with the renames in docking's CHANGELOG; one that imported a replaced entry moves to
`@n-uf/docking` or `./tiling`; one that imported `positionPopup` from the root imports it from `./popup`.

Added:
- `./stack`, **`cutEdges(stage, bands)`**: the stage cut into bands along its sides in list order (`EdgeBand`,
  `EdgeCut`, `BandSide`); the order decides the corners, a `reserve` band shortens the leftover and an `over` band lies
  over it (cut after every reserved band, so inside the final leftover, wherever it is listed). Band ids are unique (a
  repeat throws), and a stage width or height that is negative or not finite is cut as 0.
- `./stack`, **form flags** `StackForm.body`, `.folded` and `.compact`, with `formBody`, `formFolded` and
  `formCompact`: what an open panel, a folded form and an icons form stand for, each defaulting from the kind (`open`;
  `header` and `fold`; `icons`). `formSetsCross` defaults to `formBody`. Nothing changes for a form that sets none.
- `./stack`, **`stackGaps(input, item, { previous?, allows? })`**: one edge's drop places, fit only: each gap with the
  stack after the drop, its fit and the item's slot, or a refusal with its reason (`StackGap`, `StackGapOptions`,
  `StackGapRefusal`).
- **`@n-uf/placement/popup`**: the popup positioner's own entry.
- `./stack`, **`controlLadder(spec)`** and **`StackForm.tiers`**: a group's forms generated from its controls, below.

Moved (one-line migration each):
- `@n-uf/placement/scene` → `@n-uf/docking`; `@n-uf/placement/scene/cases` → `@n-uf/docking/testing`. Install
  `@n-uf/docking` and change the import; the names it renames are listed in docking's CHANGELOG.
- `positionPopup`, `PositionerRule`, `Positioned`, `Align`, `BELOW_LEFT`: root → `@n-uf/placement/popup`. Change the
  import path.
- `fitFloat`, `FloatFit`: `./scene` → `./stack` (their one home). Import from `@n-uf/placement/stack`.
- `COLUMN_REACH`, `RAIL_EDGE`: out of the root into the docking model, unexported. Use your own constant if you drew
  with them.

Renamed:
- `centre` → `center` (root). Rename the call.

Removed (one-line migration each):
- `./dock`, `./toolbar`, `./targets`, `./panels`, `./desk`, every export of each: use `@n-uf/docking` for docks,
  toolbars and panels, `./tiling` for panes (`paneZone` → `paneRegion`, `paneCentre` → `paneCenter`, `PaneZone` →
  `PaneRegion`, `PaneCentre` → `PaneCenter`, `PaneZoneOptions` → `PaneRegionOptions`, `PANE_EDGES` → `PANE_SIDES`,
  `PANE_ZONE_DEFAULTS` → `PANE_REGION_DEFAULTS`), and the root for `Target`.
- `./stack`: `stackTargets`, `StackTarget`, `StackPlace`, `StackTargetOptions` → `stackGaps` (fit only; hit zones are the
  host's), or `@n-uf/docking`'s `targets` for a window.
- `./stack`: `createStack`, `storeStack`, `readStack`, `StackState`, `StoredStack`, `StackRead` → `@n-uf/docking`'s
  `storeDockState` / `readDockState`.
- `./stack`: `stackFloatTarget`, `StackFloatTargetInput`, `FloatTarget`, `FloatDrop`, `storeFloats`, `readFloats`,
  `StoredFloats`, `FloatsRead`, `StackFloat` → `@n-uf/docking`'s float target (`float:<id>`) and stored form;
  `fitFloat` stays.
- The `@n-uf/motion` development dependency: placement's tests no longer use it.

The control ladder, in full (additive, listed under Added above):

- `./stack`, **`controlLadder(spec)`: a group's forms generated from its controls** (additive). A host declares a group
  by its controls (`{ id, tiers, foldOrder? }`, the lengths per tier longest first, plus `gap`, `grip`, `more` (the
  group's own » cell) and `cross`), and gets the ordered `StackForm[]` with `rank` and `hides` set: the tier steps one
  control at a time in fold order (rank `100 * t + i / n` for tiers 1 and 2; every later tier shares the band from 300
  in tier order, so tier steps stay under 400 for any tier count), the partial folds at the last tier that hide the
  first `k` controls in fold order (rank `400 + k / n`, so the group with the fewest hidden controls folds next), then
  `fold` (`hides` every control, rank 500) and `menu` (600). The bands are fixed, so groups of different tier counts
  keep the order across a bar. A bar of such groups runs short control by control: every group's
  tier steps, then every partial fold, then folds, and a growing fixed title gives way only after every group's `row`
  steps. There is no new solver rule: `fitStack` takes the lowest-ranked next form, passes over a form that doesn't
  shorten the stack, and grows back in the exact reverse. The shape is fixed (`n * T + 2` forms for `n` controls and
  `T` tiers; a form no shorter than the one before is still emitted), so form indexes in `previous` stay valid when a
  length changes; when the control set changes, solve the group without `previous`. `keep` lifts a pinned primary's
  last forms; `column: { icons }` adds the group's column forms. The result is `{ row, column? }`, assignable to
  `@n-uf/docking`'s `DockItem.forms`. Hosts that hand-write forms are unchanged.
- `./stack`, **`StackForm.tiers`: each shown control's tier** (additive, part of `controlLadder`). `controlLadder` sets
  `tiers` (control id to tier index, 0 the longest) on every row form it generates, for the controls the form shows,
  always a valid index into the control's own `tiers` (a control with fewer tiers than its group stays on its last);
  `fold` and `menu` leave it out, and so does every hand-written form. `@n-uf/docking` reports the chosen form's
  `tiers` on the item's layout (`DockItemLayout.tiers`) beside `hidden`, so a host draws each control at `tiers[id]`
  and leaves out `hidden` without knowing the ladder's order.

## 26.11.53

- `./scene`, **under `sideColumns: "one"`, a side with a declared column edge, empty or not, is that side's column**
  (fix). Such a column, empty already or emptied by the lift of a lone panel, left its side with no column holding an
  item, so a new-column line `column:<side>:$` was offered for the same place as that column, and a host drew two
  identical boxes under "all". The side now offers no new column: the declared column is the place. A side with no
  declared column, and a dynamic (`column: true`) column, which an empty side loses, are unchanged.
- `./scene`, **an emptied side column that the scene declares as an edge shows its guide while a panel is held
  elsewhere** (fix). Its box at real size was lost because the held panel fills the whole column, so its after-entry
  marks are empty; the lane now keeps its box as seen, and held in it nothing is drawn over the panel.
- `./scene`, **an empty lane's marks don't change when another lane is entered**, but for the corner (fix). With `spot`
  held, every other lane whose marks as seen are predicted keeps them, less the held lane's marks, which own their
  corners; before, an empty bar was cut at the columns that move aside once the held lane opens.

## 26.11.52

- `./scene`, **a lane's guide and its mark come from one layout** (behavior change in the marks as seen). An
  empty lane's guide before entry came from `lanes()` as seen and its mark after entry from `lanes(…, { spot })`, two
  layouts: an empty top bar's guide was cut at the panel columns that move down once it opens (its mark is not), and the
  corner it shares with an empty rail flipped owner on entry. Now an edge lane empty as seen with one spot (or one
  sliding spot) takes its marks, as seen, in that spot's after-entry layout, the same marks `lanes(…, { spot })` gives it
  once held and clipped to its rect over that layout, solved once per lift; its hit `rect` stays as seen. Where the
  prediction overlaps another lane's marks, `marks` gives the overlap up (to a lane not predicted; between two predicted
  lanes, to the bar), so no two lanes' `marks` overlap; **`Lane.entry`** keeps the prediction whole, each corner its
  own, and **`Lane.corners`** names the lanes it overlaps, so a landing model gives the corner to the lane the pointer
  picks (`@n-uf/motion` reads them). Lanes that hold items keep their marks; a held spot's regions are unchanged;
  `emptyLanes: "edge"` and lanes with several spots (pitched stretches) predict nothing. Host notes: a host that draws
  `lanes()` marks itself sees an empty bar's box over the columns as seen; one that draws the landing model's guides
  gets the corner rule with no change.

- `./scene`, **`SceneItem.pushable`: the gap after a run of fixed cells is a stop** (additive). In a title bar whose end
  zone holds fixed cells (a state cell and a page cell, `align: "end"`), a toolbar homed after them ("state page zoom")
  could not be put back once it had left: the cells are the end zone's anchored fixed run, a drop after them pushes them
  inward, and every such place was refused, so `stops()` and `targets()` offered nothing after them. `solve` itself
  accepts the place (`moveTo` at the index after them lands the toolbar there and moves the cells left by its width).
  A fixed item can now declare **`pushable: true`**: the anchored-run protection skips it, so the gap at the end of a run
  of such items is a stop and a target, and a drop there pushes them inward. They keep their order: no gap between two
  `pushable` items is offered, and a `pushable` item followed by an unflagged fixed one (window controls) is still a
  wedge with no place between them. Left out, nothing changes: window controls and every fixed item at an anchor keep
  their place, and row R7-end-zone-anchored-fixed-stay holds. `pushable` is a declaration of the scene like
  `Edge.zoneAccepts`: `readScene` takes it from `base`, `storeScene` never writes it, and a stored one is dropped
  (`item:<id>:pushable`). Host note: mark the cells that may yield; the stop's id is `gap:<edge>:end:<n>` with `n` the
  count of the zone's other members. In the start zone the rule is the mirror ("a movable item dropped beside it, on its
  anchor's side, may push it inward"): a `pushable` item at the edge's start makes the gap before it a stop
  (`gap:<edge>:start:0`), so flag a title only if a toolbar may go before it. New rows R7-end-zone-pushable-put-back and
  R7-end-zone-fixed-without-the-flag-no-gap-after, a test file, and the lab's kit case `kit-pushable-cells-put-back`.
- `./scene`, **in a held frame every lane's marks follow its edge** (fix). With `options.spot`, every lane takes its
  marks in the held spot's layout, but only the held lane was clipped to its rect over that layout; the others were
  clipped to their rect as seen, so where the drop moves an edge (a column pushed aside by a rail that opens) their
  marks were cut short or lost (a column's joint lines, a rail's head line). In a held frame every lane is now clipped
  to its rect over the spot's layout (`laneRectOver`); its hit `rect` stays as seen.
- `./scene`, **a turned float takes the new orient's size** (fix, additive). `orient()` (the grip menu's "lay out
  horizontally / vertically") kept the float's rect, so an upright 36 × 107 toolbar turned to a row drew its 88 × 28
  content in the old frame. A float's size is now kept per orient: **`SceneItem.floatSizes`** (`{ row?, column? }`).
  `floatSizeOf(item, orient?, floatOrient?)` gives `floatSizes[orient]`, else the legacy `floatSize` only where `orient`
  is the orient the float is in, else the item's first form's natural size along `orient` (a form that grows keeps
  `DEFAULT_FLOAT_SIZE`). `floatAt` with a rect and a hand `resize` write `floatSizes` for the orient the float is in;
  `orient()` gives the frame the size the new orient draws it at (`solve` draws a first form that does not grow at
  `floatSizeOf`, so a toolbar float given an explicit size keeps it and only one given none fits its content; one that
  grows, a panel's card, stays the float's rect), at the same place and with the same anchor, and
  keeps a growing form's rect for the orient it leaves, so turning there and back gives the same rect and a hand size
  per orient survives. The drag's float target takes the size for the orient it lands in. `storeScene` / `readScene`
  carry `floatSizes` (an entry that isn't a size is dropped, `item:<id>:floatSizes:<orient>`). **Per-orient sizes
  apply to items that declare `floatSizes`; others keep the stored rect** (`declaresFloatSizes`): an item with no
  `floatSizes` is framed exactly as before, a float at its first form at its stored rect, its legacy `floatSize` read
  in any orient and kept as it is by `readScene` and by `floatAt` with no rect, and `orient()` turns it keeping its
  rect, as before. On an item that declares `floatSizes`, a legacy `floatSize` (stored, a base item's, or in memory at
  `floatAt`) is the size for the orient its float is in, and `orient()` gives the frame the new orient's size.
  `floatAt` with a rect and a hand `resize` write `floatSizes`, so an item becomes declared once its size is set by
  one of them. Host notes: **`SceneItem.floatSize` is deprecated**: still read, written into
  `floatSizes` by the scene's own changes as they run, and removed in the next breaking release; read `floatSizes`
  instead. A host that declares no `floatSizes` sees no change: its floats keep their stored rects. A host that
  declares `floatSizes` for one orient and floats the item in the other sees that orient's natural size, not the
  stored rect: declare both. A scene already stored with a float turned before this fix reads as it was stored.
- `./scene`, **`SceneItemLayout.axis`** (additive). `solve` reports the axis every item lies along, `"row"` or
  `"column"`: a placed item's is its edge's (a bar's items lie along a row, a column's, a rail's and a rail tab's along
  a column, whatever form they took; a toolbar group's icons form is a `row` in a bar), a float's its orient. Hosts read
  it and stop inferring it from `formKind === "icons"`. It is a required field of the layout, so a host that builds a
  `SceneItemLayout` by hand adds it.
- `./scene/cases`, **the Near guides' rule, as landing rows and a check** (additive). On every frame that shows a Near
  guide of lane L, L holds the pointer (also on its own refused stretch), or L is pending, or the pointer is in open
  space within `NEAR_REACH` (12 px) of L; none shows over a refused place outside L. `nearGuideIssues(row, frames,
  before?, stretchPositions?)` checks it over a row's frames, and a row asks for it with `moving.nearGuides`;
  `moving.guideSwitches` bounds how often the lane whose guides show changes; `end.pending` and `end.landing` read the
  last frame; `LandingCaseFrame.pending` is the landing model's `pending`, which the reference host now reports. Four
  rows, `landing-near-rail-glide`, `landing-near-rail-pending-release`, `landing-near-corner-steady` and
  `landing-near-pending-corner-steady` (inside two lanes that overlap at a corner the pending lane, and its guides,
  never flicker), need `NEAR_SINCE` (`"26.11.52"`): a Near guide shows a lane only where the pointer can enter it
  (`@n-uf/motion`'s `approach.reach` is now 12 px, see its changelog). Host notes: a host on an older library skips the four rows
  (counted by the ratchet); a host that sets a larger `approach.reach` fails the rows that check `nearGuides`, as it
  shows early guides on purpose.
- `./scene`, **an empty side rail's lane is the band its drop opens** (pinned, no behavior change). `lanes()` already
  gave an empty edge (not drawn) the rect its edge takes once the held item has landed there, one rail wide (21 and
  30 px), under `emptyLanes: "real"` and `"edge"` alike (`"edge"` changes only the marks, a thin striped strip); a test
  now pins it over a real window and a library window.
- `./scene`, **a lane's marks lie inside its lane's rect** (fix). An empty top bar's lane stops where it gives way to a
  drawn column, but its marks were laid over the whole band and cut only around drawn edges, so they still ran out to
  the window's edges, over an empty side rail's marks: two lanes' marks overlapped at the corners. Every lane's marks
  are now clipped to its `rect` (a line is kept only if it lies inside), so `settle`'s corner rules, "a lane not drawn
  gives way to a drawn one, and between two not drawn the bar owns the corner", hold as written. The rule is exact: a
  lane's marks lie inside its lane rect in the layout they are drawn in. With `options.spot`, the held spot's lane is
  drawn in that spot's layout (its edge may have moved, a rail starting higher once a bar is left empty), so its marks
  lie inside its rect computed over that layout; its `rect` for the landing model is unchanged. The corner clip is one
  rule for the two: whether and where an empty lane gives way is read from the layout as seen, so a spot held on an
  empty bar (its drop draws the bar, full width) keeps its marks between the drawn rails, where its `rect` stops.
- `./scene`, **an empty edge's lane gives way to a drawn edge at a corner** (fix). `lanes()` built an empty bar's lane
  (not drawn) as its full edge width over the band its drop would draw, so an empty top bar's lane ran over a drawn
  side rail's top, and a pointer coming down the rail stayed in the bar's lane. The marks already followed "at a corner
  a lane not drawn gives way to a drawn one"; the lane's rect now does too: it is clipped along its axis to stop at the
  drawn edge's side. Only a drawn edge that takes the held item (has a lane for it) and stands across the band's middle
  line cuts: beside a drawn panel column that refuses a toolbar the corner stays the bar's lane. The clip loses no
  landing: the spots' cuts are made over the band whole and then clipped, so the spot the clip falls in starts at the
  clip, a spot whose whole stretch lies on the drawn edge is left out (the pointer there is in that edge's lane), and the
  corner clip makes no zero-length `along` stretch. Between two edges not drawn the corner is unchanged.
- `./scene`, **`SceneRefusal["reason"]` gains `"too-thick"`** (a contract change for an exhaustive `switch`: add the
  case; a host that treats any other reason like `"no-room"` needs no change). A bar thinner than every form of the
  held item but the » menu's (each sets no cross size and has a `cross.min` over the bar's thickness: a 30 px toolbar
  on a 28 px bar) used to refuse every zone as `"no-room"`, which says the bar is too short. It now refuses them as
  `"too-thick"`, so a host can say the item is thicker than the bar. `"no-room"` is kept for lack of length. One
  thickness test for every edge: a new column's line (against its template's `cross.max`) and a rail stop (against the
  rail's `width`) refuse as `"too-thick"` too, a slot's refused pieces say what its zone says, and the stretch beside a
  lone item is `"own-place"` whichever the zone's refusal for want of room.
- `./scene/cases`, **the landing rows check the hand rule** (additive: a row's `moving.hand`; a host's `LandingPlay` may
  report its `stretchPositions`). While a lane holds, the landing is the nearest landing in its lane to the pointer
  and lies within `max(48, g / 2 + 6)` px of it (`max(56, g / 2 + 6)` on the frame before a hop), `g` the gap along
  the lane between the facing edges of the two adjacent landings the pointer lies between. The rows `landing-grip-*`,
  `landing-room-*` and `landing-step-down-room` use it instead of the fixed 48/56 px, so a lane with landings far
  apart (a docked item much longer than the held one) holds its bound there: `g` is about its length less the held
  item's, plus a gutter. New exports: `handBound(g, beforeHop?)`, `HAND_TRAIL`, `HAND_TRAIL_BEFORE_HOP`, `HAND_MARGIN`,
  `HAND_FAST`. Every row that passed still passes. Decision record `docs/decisions/0001-the-hand-rule.md`. For the
  nearest clause, landings that overlap or touch the held one (no more than half a pixel apart) count as its place,
  as the checker does and the record and reference now say. A frame in a lane `lanes()` doesn't give for the row is
  held to the floor (`handBound(0)`), its issue naming the lane, instead of going unchecked.

## 26.11.51

A stretch is the room the drop makes. Host notes: additive; a host that draws hatches may read their new `givesWay`.

- `./scene`, **a neighbor that steps down to make room gives way** (fix). One rule for marks and stretches: when the
  item lands beside a room, a neighbor gives way if it moves away from the room, leaves the lane (the menu, a float)
  or takes a shorter form than it has now. For the marks, "now" is the layout they are drawn in (as seen) when no
  spot is held; with `spot` held it is the layout as seen with the held item lifted (what the window showed before
  this drop), since in the spot's own layout the neighbor is already drawn stepped down: its striped end and
  `givesWay` stay. Stretches compare with the layout as seen with the held item lifted.
  - A free stretch of a bar or a toolbar rail runs from flush after the neighbor before it to flush before the one
    after it **in the forms the drop leaves them in**, not only as seen. Where the room as seen is shorter than the
    item but a drop there steps a neighbor down, the stretch now has its sliding spot (and its pitched spots under
    `"pitched"`, not only its two ends), so the landing stays at the hand across that room; before, it stayed at a
    dock at one end while the pointer crossed the open room. A dock's push of a neighbor that keeps no room for it
    is no room made: that end stays where it is seen. The forms don't depend on the space a dock keeps, so every start
    in the stretch finds them alike, and every start that lands as aimed (within 1 px) is in the range.
  - **No sliding spot is a point; every landing a room offers has a spot.** A stretch with room for the item at a
    single start (its range under a pixel), or shorter than the item, has no sliding spot: that start (flush after the
    neighbor before it) is a plain dock, as a pitched stretch's end gives it, with the plain dock's id and no `slide`
    (`…@<pitches kept>` where a dock between the same neighbors already has that id), `home` where it is the item's own
    place. A spot already landing within 1 px of it (the item's own place, say) stays instead. So under `"free"` every
    landing `"pitched"` offers is reached, by a spot within 1 px or a slide's range, and its box and striped ends come
    from its landing. (Before this, such a stretch could show as a `…@slide` spot with `from` equal to `to`; or, where
    no plain dock landed there, as nothing: no spot, box or hatch.)
  - **The item's own place wins its landing** (fix, both modes): a dock landing a fraction of a pixel before it (on an
    over-subscribed edge) no longer takes its place, so its home spot is listed.
  - **Marks:** a box gets its striped end (`HATCH_END`) at the side of each neighbor that gives way, whether or not the
    room as seen is shorter than the item; where none moves, leaves or steps down, the box is plain. The hatch mark
    carries **`LaneMark.givesWay`**, the neighbor's id (data for hosts and tests; nothing to show). The old fallback for
    short room where neither neighbor moved (a striped end at the neighbor after) is gone: there the item fits by
    taking another form itself, and its box is plain.
- `./scene/cases`, **`STEP_SINCE`** (`"26.11.51"`) and the landing row `landing-step-down-room`: a toolbar slid at
  0.3 px/ms over room a neighbor steps down to make stays within 48 px of the pointer (56 on the frame before a hop).
  A host on an older version skips it.

## 26.11.50

Stretch positions. With `@n-uf/motion`'s sliding spots. Host notes: **a contract change**: `stretchPositions` now
defaults to `"free"`; pass `"pitched"` for the old pitched spots. Under `"free"`, commit a sliding spot through its
target's `after(point, grab)` (a release by id alone must pass the pointer), give the landing model the press's grab,
and read a release's `home` and `at` (not the target's place kind) to tell the item's own place from a move along its
stretch.

- `./scene`, **`LaneOptions.stretchPositions`** (`"free" | "pitched"`, default `"free"`) and
  **`LaneOptions.snapDistance`** (default 8). **Contract change:** `stretchPositions` now defaults to `"free"`; pass
  `"pitched"` for the old pitched spots. A free stretch on a bar or a toolbar rail is a range of landings from flush
  against one neighbor to flush against the other: `"pitched"` samples it every `pitch` px, its ends included (its
  ids and its ends changed in this release: see the room model below); `"free"` gives one sliding spot, `LaneSpot.slide` (`LaneSlide`: `{ from, to, snaps, snapDistance, step }`),
  id `<lane>/<zone>/<before>|<after>@slide`. Its `target.after(point, grab)` lands the item's start at the pointer less
  the grab, clamped and snapped (to the stretch's ends, the item's own place and any dock inside), else on a whole
  pixel (`step` 1), as a dock keeping the `space` that puts it there. A release within the snap distance of the
  item's own place is home. The stretch stays one guide box. `pitch` of 0 or less turns pitched spots off; under
  `"free"` it only sets the sampling step that checks a stretch's range (40 px when 0 or less).
- `./scene`, **the room model: contract changes.** Room is the free length an item keeps on its zone's open side
  (`SceneItem.space`) and belongs to the stretch, not to the item that sits beside it:
  - `lift` gives the item's room to the next placed item in its zone (the first that keeps room, past the flush items
    between), which stays where it is; before, the room went with the item.
  - `moveTo` and `moveAmong` consume a placed neighbor's room: an item docked into room lies flush against its zone's end of
    it (or where its own `space` puts it) and the neighbor keeps what is left. The old rule, "the item takes the space
    its new neighbor kept", is gone, and a named `space` in a `DockPlace` now changes the neighbor.
  - `floatAt` lifts first, so the room the item held goes to the next placed item as for `lift`.
  - `ROOM_SINCE` (`"26.11.50"`, `./scene/cases`) and two new `LANDING_CASES` rows: the rows that pass a neighbor keeping
    room need a library with this model; a host on an older version skips them.
  - Takeover spots `…@in:<neighbor>` in both modes: over a neighbor itself the item takes its place and the neighbor gives
    way by the item's length, so passing a neighbor longer than the room beside it leaves no gap between the landings
    either side.
  - Pitched ids at a stretch's end: the end that keeps some space is `…@to:<neighbor>` (the neighbor it lies against),
    where it was `…@<n>` (pitches kept); the open-end "dock keeping none" spots are removed. A host that keys on a
    pitched spot's id re-keys; a landing model maps a lost id to its lane's nearest spot as before.
- `./scene`, **a free start is whole pixels in the frame, the release and the commit** (`LaneSlide.step`): the spot
  carries the grain, and `@n-uf/motion`'s landing model rounds its frame by it, so the rect a frame draws is the rect
  the drop commits (before, the frame used the raw start and only the commit rounded: up to half a pixel apart). Known
  caveat: on an over-subscribed edge the solver gives fractional positions, so frame and commit can differ by about a
  pixel there.
- `./scene`, **a snap point is keyed by what it commits** (fix): a dock that lands inside a stretch (a center dock, say)
  keeps its own snap point even within half a pixel of the stretch's start, and commits as that dock. Two points merge
  only where they lie on the same start, the taken-over dock then winning. A center dock's snap moves its center
  neighbor by design.
- `./scene`, **a spot's `place` is the dock at the spot's listed landing** (fix): `place` is the dock at the spot's listed
  landing (on the item's own sliding spot its own zone, index and `space`, where it said the stretch's first zone); a
  sliding spot commits through `after(point, grab)`, and the release's `home` and `at` say where, never the place kind
  (which says "home" only for a spot whose drop changes nothing: a pitched or plain home spot).
- `./scene/cases`, **`createLandingHost`** takes `stretchPositions` (default: the library's), passes the press's `grab`
  to the landing model, and commits a release by the model's `home`; `LandingRule`'s options carry `grab` (additive).
  The landing rows hold under both values.

## 26.11.49

The gutter between a column and the pages is open space. With `@n-uf/motion` 26.11.49. Host notes: none; a host
that grew `Regions.content` itself to open the gutter no longer needs to.

- `./scene`, **`Regions.content` is the float region** (fix): `lanes()` gave a landing model `content` as the pages
  rect, so the gutter between a column and the pages was neither open nor blocked and counted as refused: with one
  column per side a flick released there landed nowhere. `content` is now where a float can land (`floatRegion`, the
  stage less its float insets), and `blocked` keeps every drawn edge, docked item, chrome and drawn rail out of it, so
  the gutter is open and a release there floats, while anything docked stays refused.
- The README is a short page of the current state; the full reference is
  [docs/placement-reference.md](https://github.com/n-uf/motion/blob/main/docs/placement-reference.md).

## 26.11.48

A place guide at every spot that says only "you can drop here", and a fix to the grab's cut (R12). With
`@n-uf/motion` 26.11.48.

Host notes:
- `LaneMark.kind` and `LandingCaseGuide.kind` gain `"hatch"`: a host with an exhaustive `switch` adds a case. A hatch is
  a cue, never a measure: a striped end inside a box (`HATCH_END`), or a thin striped edge (`HATCH_EDGE`) along a band's
  window side. Draw it in the guides' color, never the accent; inset boxes and ends 2 px, keep a thin edge's thickness,
  and keep every guide 2 px inside the window.
- Mark ids gain suffixes: `:before` / `:after` (a room box beside the held item, a striped end's side of its box),
  `#<n>` for pieces. Key drawings by id as before; don't parse them.
- As seen (no `spot`) the lifted item is drawn nowhere, so its own place is free room in its lane. Draw the held lane's
  guides from `lanes()` with `spot` (a landing model's `regionsFor`), where every lane's marks lie in that spot's layout.
- Pass the press's grab to `lanes()` (both calls, as since 26.11.46): the new `landing-grip-*` rows need it.

Changes:
- `./scene`, **the grab moves no hop past a long neighbor** (fix, R12): 26.11.46 and 26.11.47 cut every pair of spots
  on a bar or a toolbar rail at the grab, so a toolbar held by its grip hopped a long neighbor early on a bar and late
  on a rail (the landing up to about 90 px from the pointer). Landings with a gap between them are cut halfway across
  it, whatever the grab; only overlapping landings (spots a pitch apart) are cut at the grab, kept within half a pitch
  of their overlap, so a pointer back at its press point still lands home.
- `./scene`, **a mark at every spot but the held one's** (fix): the room beside the held item is a box from a pitch
  (was: only from the item's length, so blank); a growing item on a bar or a toolbar rail (a title filling its bar)
  counts at its natural length, so its slack is marked; the lifted item's own place is free room in its lane as seen;
  with a held spot whose room moves a whole edge, marks lie on the edge as drawn.
- `./scene`, **the cues** (additive kind `hatch`): room that fits is a box; room that partly fits (from a pitch,
  shorter than the item) is a box with a fixed striped end inside it (`HATCH_END`) at each side whose neighbor gives
  way, nothing drawn on the neighbor; room under a pitch, or none (touching items, a lane's end flush), is a 2 px line.
  A panel column keeps its lines. No mark covers a docked item, the held item or a float; nothing in a refused stretch.
- `./scene`, **guides follow the layout drawn** (fix): no two edge lanes' marks overlap (at a corner a lane not drawn
  gives way to a drawn one; between two not drawn the bar owns it). A virtual lane is drawn over what it would push.
- `./scene`, **`LaneOptions.emptyLanes`** (additive, `"real" | "edge"`, default `"real"`): how an empty lane is drawn.
  `"real"`: a box at its real size, the band it would open (an empty side rail's lies over the column's outer strip,
  which moves aside); `"edge"`: a thin striped strip (`HATCH_EDGE`) on the lane's window side (its own side where it
  has one). Either way its lane (the hit strip) stays one rail wide, and its marks are cut around every item docked in
  a bar or a toolbar rail: an empty lane's box never covers a toolbar.
- `./scene`, **home within half a pitch** (fix): on a bar or a toolbar rail, the item's own place is one landing for
  half a pitch around it; another spot landing that near (a center dock beside a place near the bar's middle) is
  home's, so away and back to the press point lands home. Panel columns are unchanged.
- `./scene`, **a rail drop strip's lane is the strip** (fix, `Scene.railDrop`): a side's rail lane was the hull of its
  hit and landing, the whole column where one is docked there, over the column's own lane; it is now the strip at the
  window's side (`railStripWidth`), so a plain drop in that column goes by halves (R8). It is marked `Lane.owns`
  (additive): the strip owns its rect, and a landing model gives it the pointer inside it over a column it overlaps
  (a flush window's), once the pointer came into it, so a panel settled in the strip lands in the rail.
- `./scene/cases`, **absolute R12 rows** (additive): `landing-grip-past-long-neighbor`, `landing-grip-across-items` and
  `landing-grip-up-the-rail` slide a toolbar held by its grip past or across neighbors at 0.15 px/ms, within 48 px of
  the pointer (56 on the frame before a hop, `LandingCase.moving.trailBeforeHop`, additive). They need `GRIP_SINCE`
  (26.11.48): a host on an older version skips them; on 26.11.46 or 26.11.47 they fail.

## 26.11.47

Landing rows for hosts with their own geometry, and a docs correction. No layout, target or `lanes()` change. Host
notes: a host whose window differs from a row's (its own gaps or paddings) returns `before` from `play`, its layout at
the press; without it the back-home rows compare with the row's window as before.

- `./scene/cases`, **`LandingCase.home`** and **`LandingPlay.before`** (additive): `home` checks that after the release
  the item lies where it lay at the press, on the same edge, in the same order there and at the same rect, against the
  play's `before` (else the row's scene as solved). `landing-back-home-bar` and `landing-back-home-rail` use it instead
  of pixel values of the row's window, so a host whose rail has a gap no longer fails the rail row by that gap.
  `landingIssues` takes `before` as an optional fourth argument; the reference host reports it.
- `./scene`, **`Scene.barZones`** (docs): what it does under a landing model, which the 26.11.45 notes didn't say. It
  moves each zone's extent, so it changes which zone a pointer picks among `targets()` and, since a zone left with no
  room gets no drop, which of a bar's drops exist and where its refused stretches lie. `lanes()` cuts between spots by
  their landings, not by zones: under a landing model it changes which spots, refused stretches and place guides a
  bar has, never the rule that cuts between spots (the cuts follow whichever spots exist). It is not needed for the
  landing model.

## 26.11.46

A fix for hosts on the landing model. Host notes: pass the drag's grab to `lanes()` (`{ previous, grab }`, and the
same in the `regionsFor` call with `spot`), the offset a target's `after(point, grab)` already takes. A host that
doesn't gets exactly the stretches of 26.11.45, and fails the two new landing rows.

- `./scene`, **`lanes()` takes the grab** (fix, additive option): on a bar or a toolbar rail the cut between two spots
  lay halfway between their landings, where the pointer is only when it holds the item at its middle. Free-stretch
  spots lie a pitch (40 px) apart, so the item's own place was picked only within about 20 px of its middle: a toolbar
  pressed near one end, taken away and brought back to its press point landed on the spot beside its own place, one or
  two pitches over. `LaneOptions.grab` puts each cut there, along the item's own length, halfway between the points
  the pointer would hold in each landing (landings of one length), so the press point lies on the item's own place
  however far from its middle it was pressed. Across the item, and in a lane across its length, the middle counts.
  Without it, the item's middle is the grab (as before). Panel columns cut by halves whatever the grab. Pass the
  press's grab, constant for the drag. Not settled here: where another lane's band overlaps the press point (an
  empty bar's band over the end of a rail), that lane can still take the pointer first.
- `./scene/cases`, **two landing rows** (additive): `landing-back-home-bar` and `landing-back-home-rail`, a toolbar
  pressed near one end, taken into the document and brought back to its press point, ending on its own place. They
  need `GRAB_SINCE` (26.11.46): a host that says it runs 26.11.45 skips them. The reference host
  (`createLandingHost`) passes its grab to `lanes()`.

## 26.11.45

The geometry for the landing model, opt-in: a scene that sets none of the new fields lays out, targets and stores
exactly as in 26.11.44. Host notes: `SceneItem.space` is stored once an item keeps space, and 26.11.44 or older drops
it on read (listed as `item:<id>:space`), so a host that sets it doesn't roll back across versions; the landing rows'
ratchet is due on 2026-12-31 (`LANES_DEADLINE`), from when a host that runs `lanesRatchet` must skip none. With
`@n-uf/motion` 26.11.45 (`createLandingModel`).

- `./scene/cases`, **landing rows** (additive): `LANDING_CASES`, the landing model's properties as rows (a path at a
  speed, what holds on every frame, at the end and after the release), `runLandingCases`, the reference host
  `createLandingHost({ landing })` (the model is an input: placement doesn't import motion), and the ratchet on skipped
  rows, `lanesRatchet`: the count may only fall, and from `LANES_DEADLINE` (2026-12-31) or the breaking release every
  row runs. Each row needs `requires.lanes.since` (`LANES_SINCE`, 26.11.45, the first release with `lanes()`). The rows
  are not in `CASES`, so a suite that runs `CASES` is unchanged.

- `./scene`, **`lanes()`** (additive): a drag's lanes (every edge that takes the item, and the virtual ones), each with
  its spots in order (landing, target, stretch: in a panel column the cut is at the middle of the item two spots share,
  as drawn; in a bar or toolbar rail it is halfway across the gap between their landings), refused
  stretches, refused places outside lanes, the content and what blocks it (the chrome and a drawn declared rail
  included), the stage, the float region, the item's size, the float target and the drag's refusals (one generation), for
  a landing model. Spots are stable by
  id; a bar's or a toolbar rail's free stretches, an empty bar's included, get spots at `SPOT_PITCH` (40 px). Each spot
  keys where its drop draws the `others` (two spots with one key differ only in the held item); each lane carries its
  place guides' `marks` (lines between items and at its ends, a box per free stretch, never over an item, only where a
  drop lands, and none on the held item's own edge), each with a stable `id` naming what it separates other than the held
  item, in the layout as drawn; a refused stretch shorter than the item joins its spots. Beside an item that keeps space
  there is also a dock that keeps none, and a growing title's length beyond its natural length counts as free stretch.
  Remembered per scene and options; `options.spot` reworks only the held lane, in that spot's layout. A float or a new
  column clears an item's `space`.

- `./scene`, **`SceneItem.space`**, **`DockPlace.space`** (additive): free space an item keeps on its zone's open side,
  out of the edge's spare length; a dock move sets it (0: none), and with none named it takes the space its new
  neighbor kept on that side (the space stays where it lies); the stored form keeps it. With no item keeping space,
  nothing changes.

- `./scene`, **`Scene.sideColumns`**, **`mergeSideColumns`**, **`isSideColumn`** (additive). With `sideColumns: "one"` a
  side has at most one column: a drag offers a new-column line only on a side with no column holding an item once the
  item is lifted. `mergeSideColumns` merges a side's columns into the outermost (items in ring order, the outermost's
  id and size kept), for a host reading a stored layout. Absent, nothing changes.

- `./scene`, **`Scene.barZones`** (additive). With `"nearest"`, a bar's zones meet halfway between the landing rects
  either side of each boundary instead of at thirds. Absent, nothing changes.

- `./scene`, **`heldRect(scene, id, size, pointer, grab)`** and **`SceneTargetOptions.floatFromHeld`** (additive): where
  a held item lies, the grip under the pointer where it fits, else moved just enough to lie wholly inside the float
  region (the stage less the inset at its left and right). With `floatFromHeld` the float target starts from that rect;
  without it, float drops land as before.

- `./scene`, **`Scene.foldedColumnDrop`** (additive). With `"end"`, no drop changes an item's collapsed state. For an
  item arriving from elsewhere, collapsed titles (a column drawn as a rail, or a declared rail) are one drop place over
  their whole length, tiles included, after the last member: an open panel opens the column at full size, a collapsed
  one becomes the last title tile. A tile still moves within its own rail. Rail drop strips and the rail stops that fold
  an open panel are not offered. Without it nothing changes.

## 26.11.44

- `./scene`, **the content gives way to chrome** (additive). `contentMin.chromeWidth` is a lower content floor for
  chrome: compact rails and side toolbar bars may narrow the content down to it while the panel columns keep their
  width and move aside; below it a column shrinks, then folds, as before. A compact rail or a side toolbar bar is
  chrome only on a side with a column template or a declared rail (`isSideBar`), so on a side with neither it gets no
  floor benefit. A floor of 0 or less lets chrome take all the content. The columns alone still leave
  `contentMin.width`. Chrome within that allowance is quiet: content it narrows between the two floors carries no
  `content-narrow`, and `columnRoom` stays true (no `no-column-room`), so a toolbar rail never flips a host to its
  narrow layout. `content-narrow` fires when the columns' own need takes the content under `contentMin.width`, or once
  it is under the floor; its `min` is `contentMin.width` less what chrome takes within the allowance (a host that says
  "needs at least …" reads `contentMin.width`, not the note's `min`). Width only: top
  and bottom bars keep giving way by `contentMin.height`. A floor above
  `contentMin.width`, or one that isn't a number, changes nothing. Scenes without it lay out and target exactly as
  before.

## 26.11.43

- `./scene`, **`Target.roomHit`** (additive): a target that opens its room and changes an edge's thickness around the
  content (an empty rail beside a column, a new-column line, an empty bar's strip) carries the smallest rect holding its
  hit and its landing rect. The drag intent then holds it there once the room is open: the drawn room is its zone, so a
  pointer that drifts inside the rail it opened keeps it. A refusal or a place no more precise under the held room
  doesn't take over; those places are reachable once the pointer leaves the room. While a shown empty bar's room is
  open, an equal-priority gap under it (for example a corner gap of a side bar) is reachable only after the pointer
  leaves that room. Rail drop strips don't carry it.

- `./scene`, **an empty rail or bar is entered over its drawn depth** (behavior). Its targets' hits run as deep as a
  drop draws it (the rail's or the bar's drawn depth) instead of a 12 px band, over columns that refuse the item too;
  past the thin band that depth never takes the zones of a drawn edge that take the item. An empty column keeps the thin
  band.

- `./scene`, **`EDGE_ROOM_HOLD` is 0** (behavior, was 70 ms). A rail target or a new-column line against the window's
  left or right edge shows with its room on the frame an aiming pointer enters it, so a toolbar held at the edge no
  longer jumps away across the column and back. Grazing the edge with a held item now opens its rail. The accepted cost:
  over recorded sweeps along the window's edges, about 29 rail openings instead of 20, mostly from grazing the edge.

## 26.11.42

- `./scene`, docs: **a refused place is never drawn.** The docs no longer suggest a tint or outline over `refusals()`:
  a host draws nothing there and may say "Can't go here" at the pointer while the frame's `refused` is set. The
  refusals and `refusalTargets` are unchanged.

- `./scene`, fixed: **a target's room opens with it where its indicator would cover what moves** (additive). A target
  whose slot overlaps an item its drop moves (an empty toolbar rail pushing the panel column, a new-column line, a bar's
  strip over the columns) now carries `opensRoom` (`Target.opensRoom`). That includes an item of the edge the dragged
  item leaves when the drop pushes it; one that only closes up over the dragged item's place doesn't count, and neither
  do the items of the edge dropped on, so a gap between a column's cards stays as it was. With `@n-uf/motion/drag`'s
  `opensRoom` the indicator and the room come in one frame, so these targets show later than they did, and never over
  what they move. How long they wait: a rail target or a new-column line against the window's left or right edge,
  `roomHold` = `EDGE_ROOM_HOLD` (70 ms, new); any other, `roomAfter` (160 ms); a rail drop strip's target, no further
  wait once its dwell has armed it, and it carries `opensRoom` too. A release before the target shows still lands on it.
  A host that draws only a marker opens the room on `frame.room && frame.shown?.opensRoom`, for all of them. The room's
  geometry is unchanged.

## 26.11.41

- `./scene`, **`use` is idempotent** (behavior change). `use(scene, id)` on an item whose `used` is already strictly
  greater than every other item's gives back the same scene object, so a press on the newest item stores nothing new;
  any other item, or one tied with another, is bumped to the newest age plus one as before. A drop's result is `use`d
  the same way, so moving the item that was already the newest keeps its `used` (layouts are unchanged: only the
  stored age differs). `raise` already gave back the scene for the top float; `floatAt` and `moveTo` don't bump ages.

- `./scene`, **`Edge.zones`** (additive): the zones an edge has, default all three. `zones: ["start"]` makes a side
  rail one stack along its whole length: its whole length offers the start zone's gaps by position, with no center or
  end gaps, ids or refusals for a kind it takes; a drop on it names no zone, so the item keeps its own `align`, and an
  item lent back to a bar through `showIn` lies in its own zone there. A fixed item whose `align` names a zone the
  edge lacks (`align: "end"` on a `zones: ["start"]` edge) lies in the edge's first zone, with its span, its stored
  `align` unchanged. `zoneTakes`, `zonesTaking`, `edgeTakes`,
  `zoneIn` and `namesZone` read it (with `zoneAccepts` too, a zone takes a kind only where both say so). Two zones
  split the length in halves. Never stored; `readScene` takes it from `base`. Scenes without it are unchanged.

## 26.11.40

- `./scene`, **a drop names a zone only where the edge offers a choice** (behavior change). A gap drop, a strip, or
  `moveTo` with `zone` sets the item's `align` only when more than one zone of that edge takes its kind (`namesZone`,
  new). On a one-zone edge, such as a rail that takes groups at its start only, the item docks in that zone and keeps
  its own `align`. So a group from a bar's end zone, dropped on such a rail while it is drawn and lent back to the bar
  through `showIn` once the rail is hidden, lies in the bar's end zone again, not its start. A rail whose zones all
  take the kind (no `zoneAccepts`) still offers the choice, and a drop on it sets the zone; a host that wants its rail
  to keep the groups' own zones declares `zoneAccepts: { start: [kind] }` on it. That declaration also changes the
  rail's targets: its center and end gaps for that kind go, and those thirds give `not-accepted` refusals instead.
  Layouts, targets and refusals are otherwise as before; only stored `align` after a drop into a one-zone edge changes.

## 26.11.39

- `./scene/cases`, **conformance row C17 requires the scene's own rail drop.** C17 now carries
  `requires: { railDrop: "scene" }`, so a host that lays its own rail strips skips it, as it does the other rows whose
  pixels depend on the scene's rail drop strips.

- `./scene`, **an item's zone is its own** (behavior change). A move sets `align` only when the drop names a zone (a
  gap in a zone, a zone's slot, `moveTo` with `zone`); a rail, a new column, home, `dockHome` (the start scene's
  `align`) and `moveTo` with no `zone` keep it. Before, a move to a rail stored the rail's start zone, so a group from a
  bar's end zone, docked on a rail and later lent back to that bar through `showIn`, landed in its start cluster. An
  item lies in its own zone where its edge takes it there, else in the first zone that does (`zoneIn`), one rule for
  every edge and for lent items; its stored `align` is unchanged. Scenes whose items all lie in zones their edges take
  lay out, target and store exactly as before. An item stored in a zone its edge doesn't take (a group with no `align`
  in a column whose start zone takes only panels) now lies in the first zone that takes it, the column's tray, where it
  lay among the panels before; `zoneExtents` and the gaps count it there. For a host this shows when it adds
  `zoneAccepts` (a tray or deck) to a column whose stored scenes already hold groups with no `align`: on upgrade those
  groups move from the start cluster to the tray at the column's foot, and that column's gap ids change
  (`gap:<col>:end:0` appears). The stored scene is unchanged by reading and storing it. To know where an item lies, read
  `SceneItemLayout.zone`, not `scene.items[id].align`, since the two can now differ; a host that wants to rewrite its
  stored scenes can set each item's `align` to `zoneIn(edge, item)` (exported).

## 26.11.38

- `./scene`, **`Edge.showIn`** (additive): a hidden edge that names another, static edge lends it its items, which lay
  out, target and stop as if they sat at the end of that edge, while the stored scene keeps them in the hidden edge. Home
  gives back the scene itself; a real move takes the item out of the hidden edge; shown again, the hidden edge holds
  every item no drop moved. Only items whose kind that edge takes are lent (in the first zone that takes them, where
  their own doesn't). Never stored (`readScene` lists a stored one as `edge:<id>:showIn`); a `showIn` naming the edge
  itself, no edge, another hidden edge or a dynamic column (drops make and delete those) is ignored and noted as
  `show-in-ignored`: `SceneNote` gains that code, so an exhaustive `switch` over `code` needs a case for it. A moved
  item keeps its stored zone unless the drop names one. `canFold` and `fold` read a lent item where it is drawn. Scenes
  without it are unchanged.

- `./scene`, **the window's edge belongs only to the targets drawn against it** (pick change). Every refusal now
  carries the stage as `bounds` (`SceneRefusal.bounds`, passed on by `refusalTargets`), and so does the float target
  (`Target.bounds`): with `@n-uf/motion/drag` 26.11.38 they hold only points strictly inside the window. A pointer a
  host clamps exactly onto the window's edge (`x + width`; one clamped to `width - 0.5` still picks inside) picks a gap
  or slot whose hit reaches the edge (P7-end-reach still lands in the last gap), else nothing: a drop past the window over open space, or past a refused bar, commits nothing, where it floated
  before. Conformance row C17's expected answer changed (the float dropped past the stage's right edge stays where it
  was), and new row `P7-past-a-refused-bar`; a host on an older library fails them until it upgrades. The reference
  host's `pickTarget` and `PickCandidate.bounds` follow.

- `./scene`, **a target always beats a refusal where they meet** (pick change). A refusal ranks at the new
  `REFUSAL_RANK` (2.5, from the package root with `pickRank`), whatever its `priority`: an ordering rank, not a
  priority (priorities stay the integers 1 to 3; `refuse: true` is the tier), after every target of priority 1 and 2,
  before priority 3. A test holds it equal to the drag intent's `REFUSAL_RANK`. `@n-uf/motion/drag`'s `targetAt` (26.11.38) applies it; the reference host's
  `pickTarget` and `PickCandidate.refuse` follow. A refusal that shared an edge with a larger target took that edge (a
  gap's last row of px on a refused bar, the outer new-column line where it ends on a status line); now the target
  does. New conformance row `P7-target-meets-a-refusal`. A host on an older drag intent fails it until it upgrades.

## 26.11.37

- `./scene`, **`Edge.hidden`** (additive): an edge kept in the scene with its items but not in the window, such as a
  bar the host doesn't draw or a rail it has turned off. It is view state, the host's each time it builds the scene. It
  takes no room, and the rest lays out as if it and its items weren't there: `solve` leaves both out of the layout, with
  no give-way or folds for them. It has no targets, refusals or stops, and neither do its items. A drop elsewhere keeps
  it as it was, a target that commits nothing gives back the scene itself, and `moveTo` into it is refused.
  `storeScene` keeps its items but never writes `hidden`; `readScene` takes `hidden` from `base` (a stored one is
  ignored, `edge:<id>:hidden`). A column a drop makes never takes a hidden edge's id, and a side where a drop makes or
  removes a column is numbered again with the hidden edge at its own place. Scenes without it lay out and target exactly
  as before.

## 26.11.36

- `./tiling`, fixed: **a split with no room for its gap keeps its panes inside its rect.** When a split's rect was
  narrower than the gap, `layoutSplit` laid its second side a gap past the split's start, past the rect's end and even
  outside the area (at no size, so it drew nothing, but its rect lay outside). It now lies at the rect's end. Wherever
  the room is above the gap, every rect is exactly as before.

- `./scene`, **`SceneFloat.since`** (additive): when a float was floated, as a sequence. `floatAt` and
  `moveTo(…, { kind: "float" })` give a newly floated item one more than the largest `since` among the scene's floats
  (1 when there are none); moving a float that already floats, `raise`, `use` and `resize` keep it, and an item docked
  and floated again gets a new one. `storeScene` / `readScene` round-trip it; `readScene` drops a value that isn't a
  number from 0 to `Number.MAX_SAFE_INTEGER` as `float:<id>:since` (past it, one more is the same number), and a new
  `since` never goes past it. Scenes without it lay out as before.

- `./scene`, **an anchor with an offset** (additive). A float's `anchor` (in `SceneFloat`, `moveTo`'s float place and
  the stored form) also takes `{ at, dx?, dy? }`: flush with `at`'s side or corner of the content, then `dx` px right and
  `dy` px down, still following the content. A host stores "the top-right corner, 12 px down" instead of a pixel x that
  the clamp on reload moves. `storeScene` / `readScene` round-trip it; `readScene` keeps it as stored and drops a bad
  offset field as `float:<id>:anchor:dx` (or `:dy`, or the field's name). New types `FloatAnchorAt` and
  `FloatAnchorOffset`, and `FLOAT_ANCHORS` lists the names. The string form is unchanged. **Source break for hosts
  that read `anchor`:** it is now `FloatAnchorAt`, not `FloatAnchor`, so code that reads it into a `FloatAnchor`,
  indexes a `Record<FloatAnchor, …>` with it or switches over its names no longer type-checks. Hosts that read `anchor`
  as a name now narrow first: `typeof a === "string" ? a : a.at`, or the new `anchorName(a)`. Hosts that only write
  names are unaffected.

- `./scene`, fixed: **an anchored float keeps clear of the other floats.** Floats were kept clear of docked items,
  bars and chrome only, never of each other, so Float from a menu (`moveTo(scene, id, { kind: "float" })` with no rect,
  anchored to the content's top-right) laid a group exactly on a float already at that corner, and a second group
  exactly on the first. An anchored float is now also kept clear of every float with a rect of its own and of the
  anchored floats floated before it (smaller `since`, a missing one counting as 0, then smaller id), by the same
  nearest-clear-place search (`fitFloat`): a float already at a corner stays there. The stacking order plays no part,
  so `raise` still reshapes nothing. With no place clear of them all, it lies where it did before. A float with a
  rect of its own keeps it. Scenes with no anchored float, or whose anchored floats covered no float that wins over
  them, lay out exactly as before. Conformance row C14b's expected answer changed: its float now lies beside the float
  already at that corner, at x 240, so a host that runs the cases suite on an older library fails C14b until it
  upgrades.

- The older entries `./dock`, `./desk`, `./panels`, `./toolbar` and `./targets` still ship: superseded by `./scene` and
  `./tiling`, removed in the next breaking release.

- `./scene`, **bars give way by height** (additive). A top or bottom bar with `Edge.giveWay` (which already made a
  static side edge give way like a column) now gives way to `contentMin.height`: while the content is shorter (overlay
  bars counted), such bars shrink across toward their minimum, then fold one by one, their items stepping to the next
  form that fits across (a panel's title bar), unkept before kept, the oldest first. New notes `bar-shrunk`
  `{ edge, from, to }` and `bar-folded` `{ edge }`; the edge's `shrunk` is set. A bar with `giveWay` never draws an item
  thinner across than its form's `cross.min`. Scenes without `giveWay` on a bar lay out as before.

- `./scene`, fixed: **an overlay bar honours an explicit `span: "full"`.** An overlay top or bottom bar lay over the
  content only, between the columns, whatever its `span`. One that sets `span: "full"` by name now runs across the
  full bars' width, over the side columns too, at the content's top or bottom; the columns keep their height. An
  overlay bar with no `span` keeps exactly its old layout, content-wide (an undrawn bar marked overlay changes nothing),
  and so does one with `span: "between"`.

- `./scene`, fixed: **an edge whose zones take nothing for a kind is no drop place for it, and no refusal.** A side
  rail that lists toolbars but takes them in no zone (`zoneAccepts: {}`, a rail a host doesn't draw at a narrow width,
  keeping its stored items) still gave a toolbar drag a "not accepted" refusal band 12–24 px wide along the window's
  edge, where nothing is drawn. Drop targets and refusals now ask one test, `accepts` listing the kind and at least one
  zone taking it: such an edge counts exactly as one whose `accepts` lacks the kind. Empty, it gives nothing; drawn
  with its stored items, it gives that edge's one refusal over its drawn rect, as before for any edge that doesn't
  take the kind. The stored form and `readScene` still read `accepts`. The test is exported as `edgeTakes(edge, kind)`
  (beside `zoneTakes` and `zonesTaking`), so a host can ask it too. New row R9.

- `./scene`, **chrome with a scope** (additive). A `chrome` entry is now a `SceneChrome`: a rect with an optional
  `for`. The default, `"all"`, is the chrome as it was: floats keep clear of it and no drop target lies on it. With
  `for: "floats"`, only floats keep clear of it (a drop, opening one, a window resize, a resize by hand), and the
  edges, give-way and every docked target ignore it, so a kit's 24 px spine over the right column keeps that column's
  gaps, lines and rail. Plain rects work as before. Chrome is not part of the stored form.

- `./scene`, fixed: **a grip's double-click folds, it never steps to a variant** (host note). A toolbar group with
  forms full, compact, minimal and a menu went to compact when folded by hand: `fold` set `from: 1`, "one step down",
  which is a fold only for panels whose second form is their header. A hand fold now always goes to the folded form on
  the axis the item lies along: a panel's `header`, a group's `fold` (its grip and »); a thumbnail anchor (a fixed item
  on a `foldable` edge) with neither folds to its `rail` tile as before. Give-way still steps down from there (rail,
  menu), and unfolding brings back the form the room allows. An item with no folded form there can't be folded by
  hand: new `canFold(scene, id)` is false, `fold(on)` changes nothing (a host leaves the double-click off), and it draws
  unfolded. `from` keeps its stored meaning, "folded by hand" (1 or more), so stored scenes read as before: panels
  whose second form is their header behave exactly as before (a panel with another form before its header now folds
  to the header); a group's old `from: 1` now folds it. `foldedBy`, the rail drop strips and the new-column lines read
  the fold as it shows. New row R8 and a sweep property.

## 26.11.35

Not published: its release run failed on a test timeout. Everything below ships in 26.11.36.

- `./scene`, fixed: **a target left too thin to reach.** The new-column line beside a 28 px rail drop strip was left a
  6 px sliver (a kit saw 18 × 12): the column lines take only what the other edges leave. Now every target keeps a
  reachable hit of at least 12 px across by 24 px along, taken from the space beside it in its own zone where nothing
  else is aimed at, or from a neighbor's surplus that still keeps its own minimum (the lower-ranked one first). Home,
  a drop strip, a refusal, the chrome and the stage's edge never give way, and a gap never grows over another drawn
  edge; where nothing can spare the space, the target stays as it was (still a stop and in "Move to"). Some hits move
  by a few px as a result: beside a 30 px column its gaps now take 12 px and the outer column line 18. The column line
  at the seam between two touching columns is now 12 px wide and overlays the outer column's edge by 6 px (only a
  column line may grow over another drawn edge). No case row changed.

- `./scene`, **refusals for the drag intent** (additive; host note). `refusalTargets(refusals)` gives each refusal as a
  target marked `refuse: true` (the root `Target` gains the optional `refuse`; `refusal` holds the `SceneRefusal`).
  Pass them to `@n-uf/motion/drag`'s intent with the targets and read the frame's `refused`: a kit's rail stop, held
  by its band, used to hide the refusal under it. `./scene/cases`' `withRefusals`, and so the reference host, picks the
  same way. A host that doesn't pass refusals keeps working as before. `PickRule` is now generic over what it reads
  (`PickCandidate`: `id`, `priority`, `hit`, `hits`), so one rule picks among targets and refusal targets alike;
  `@n-uf/motion/drag`'s `targetAt` fits it as before.

- `./scene`, fixed: **a toolbar dropped next to a movable item behind fixed ones was refused.** In a title bar whose
  end zone holds two fixed readouts and then a movable toolbar, packed from the end, every drop in the zone after the
  readouts was turned away, because it pushed them, and the stretch over the toolbar showed "No room here". Now only
  the fixed items at a zone's anchor (from the start zone's first item, or the end zone's last, up to the first movable
  one) keep their place against a drop in that zone; a fixed item behind a movable one is placed by that movable's size
  and may be pushed. Every fixed item of the center zone, and of the other zones, keeps its place as before. A gap
  between two fixed items has no place to aim at and is not offered, so a movable item's leading half is the gap before
  it and its trailing half the gap after it. New rows R7 (two pushed, one where the anchored readouts stay) and a
  property test over fixed items in all three zones.

- `./scene`, **refusals match the drawn edge** (host note). An edge that takes the dragged kind in no zone (a title
  bar or toolbar for a panel) now gives one refusal, `refuse:<edge>:start` (`n = 0`), per wholly refused edge: its
  drawn rect, fixed items included, in the stage, less what targets own; where a target splits it, every piece of 1 px
  and more is in the new `SceneRefusal.hits` (`hit` the largest; the pointer is in the refusal in any piece, and the
  reference host's `withRefusals` reads them). It used to give a refusal per zone, reaching
  `endReach` (24 px) past the edge's ends and leaving its fixed items uncovered, so a host's tint and "Can't go here"
  tag didn't match the drawn bar. A refused zone of an edge that takes the kind elsewhere keeps its slot's tile, now
  inside the edge's ends. No refusal reaches past the stage any more. A host that keyed on `refuse:<edge>:<zone>` for
  the other zones of such an edge reads the one id instead: rows C25 and P13-kinds now expect `refuse:toolbar:start`
  and `refuse:tools-bar:start` at the pointer. A new property category, `refused-edge-drawn`, holds it in every mode.

- `./scene/cases`, **a host-declared docking width** (additive): `CaseHost.dockMinWidth` (and `AsyncCaseHost`'s) is
  the narrowest stage width at which the host docks panels (absent: every width). The 110 rows whose expected outcome
  depends on docked panels (the content beside a docked column included) carry `requires: { docks: true }`, set by one
  rule from each row's expectations when `CASES` is built (a row may state `docks`, true or false, to override), and
  the runner skips such a row when its stage is narrower than that at any point: the result is `ok` with one `skipped`
  entry that says why. `CaseRequires.docks` is the one requirement the runner reads.

- `./scene/cases`, **the three P16 rows that aim at the window's edge pixels** (first px, last px, 9 px in) carry
  `requires: { railDrop: "scene" }`, as P6-outer-line-at-11-px does: a host that lays its own rail drop strips skips
  them.

- **New entry `@n-uf/placement/tiling`**: panes that divide an area with no overlap, on the root geometry and `Target`
  alone. Order layouts (`masterStack` with a `ratio`, `columns`, `grid`) and `orderTargets` (one target per index a
  dragged pane could be inserted at); the split tree (`Split`, `layoutSplit`, `splitPane`, `removePane`, `swapPanes`,
  `panesOf`, and `splitFromOrder` for dwindle, split along the longer side), where a split may carry an `axis` and a
  `ratio`; a pane's drop regions (`paneRegion`, `paneCenter`, `PANE_SIDES`, `PANE_REGION_DEFAULTS`: the center and
  four sides), `dropOnPane` (the center swaps, a side splits with that side's axis and ratio 0.5; a drop on a pane
  that isn't there, or on itself, changes nothing) and `paneTargets` (`{ except, key }`: ids `pane:<key>`, keys
  unique); and `giveWay`, which floats the newest pane while one breaks its minimum. `layoutSplit` clamps a ratio to
  0..1 and never gives a negative size. README: Tiling.
- `./targets`, **deprecated: the pane drop zones.** `paneZone`, `paneCentre`, `PaneZone`, `PaneCentre`,
  `PaneZoneOptions`, `PANE_EDGES` and `PANE_ZONE_DEFAULTS` now wrap `./tiling`'s `paneRegion`, `paneCenter`,
  `PaneRegion`, `PaneCenter`, `PaneRegionOptions`, `PANE_SIDES` and `PANE_REGION_DEFAULTS` (same results; the old
  option names are mapped). They stay until the legacy entries go. `./dock` lays out its documents and its tiling tree
  with `./tiling` (the same rects, to the bit).
- `./dock`, **no negative tile sizes**: where a tiling tree's center held more documents than its gaps leave room
  for, a tile's width or height went below 0; it is now 0.

## 26.11.34

- `./scene`, **over an unarmed strip** (docs and a property test, no behavior change). A kit reported that at 700 px
  with a flush 200 px card window, x 0–4 showed the rail's `no-room` refusal and x 5–10 showed nothing. The library
  doesn't reproduce it: with those numbers (Annotations lifted, the left column folded into its rail), x 0–9 is the
  refusal and x 10 on the new-column line, and across widths 560–1400, both hit bands, both window shapes and every
  item, no refusal lies under an armable strip and no edge point is a hole. Nothing shown over a strip that hasn't armed
  is the pre-arm state: the README's host contract now says a host draws the strip's highlight from the intent frame's
  `arming`, and that a refusal never lies under an armable strip (the new property test). The README's paragraph on the
  new outermost column's line inside a strip now matches its band rule.
- `./scene/cases`, **`resolvePlace` aims outside the dragged item's own rect** whenever a point there reaches the
  target, as a person aims; a drag intent's home gate then never holds the aim. `AimArea.own` (additive) is that rect
  (a held float's too); without it, the list's `home` target's hit. The reference host passes it.
- `./scene/cases`, **P9-to-the-other-rail shows both rails in either window.** At 600 px window B's left column (200 px
  card, flush, 32 px rail, `contentMin` 320: 552 px) still fits, so Pages stayed open. The row's width is now derived
  from the windows (the least width at which A's or B's left column no longer fits, less a step: 540 px), so both rails
  show on a host at either window's numbers; a test plays it at both.
- `./scene`, fixed: **with card halves (`hitBand: "middle"`) and a rail drop strip, the new outermost column was
  missing.** Moved inside the strip, the line for `column:<side>:0` was cut again by every other target, and a column's
  card halves cover its whole width, so nothing was left: neither `targets()` nor `stops()` offered it. The line now keeps
  the band it owns, as without a strip (it beats the inner column it would push, card halves included); only home, a
  blocked rect and the other column lines take from it, and the inner columns' gaps and refusals on its side stop short
  of it. With default bands, the gap between two panels at the side's edge now also gives the line its band.
- `./scene/cases`, **rows that mean a new outermost column aim by place.** P6-new-outer-column-from-outside (now
  reached from the content, resting on the float first) and P6-left-outer-edge aim at `column:<side>:0` with
  `resolvePlace` instead of 11 px from the window's edge, so they hold with a rail drop strip (a UI kit's panel
  `railDrop`) as without. The 11 px pixel check is its own row, **P6-outer-line-at-11-px**, with its precondition:
  `requires: { railDrop: "scene" }` (new, additive), so a host that lays its own strips skips it.

## 26.11.33

- `./scene`, fixed: **a float stored taller than the clear stage was drawn over the bars.** `solve` sized a float to the
  floats' region (the stage less its left and right inset), so one stored at the body's height lay over the top and
  bottom bars by their height. Its size is now clamped to the room that region leaves clear of the bars and chrome
  across it, along each axis, never under its floor (`floatMin`, else its form's minimums); only a floor larger than
  that room keeps the floor and covers (`float-covers`). It is the one clamp `fitResize` lays floats with, so a resize
  still previews its commit. A stored oversize float is drawn clear on the next `solve`; `readScene` is unchanged.

## 26.11.32
- `./scene/cases`, **`requires.intent`** (additive) and **row R4b-leaving-the-band**: a row that checks what a drag
  intent adds to the pick at a point names `requires: { intent: true }`, and a host without one (the in-memory host)
  skips it. R4b leaves a shown gap from inside its hit: just past the hit the intent's band holds it, past the band
  nothing shows. R4-band-at-a-boundary keeps its id, retitled to what it checks: the hit area's boundary alone.
- `./scene/cases`, **refusals win, on every host.** The reference host (`createSceneHost`) now honours `refusals()`:
  over a refused tile, where nothing more precise than the float is under the pointer, nothing is picked, and a release
  there puts the item back ("No room here"), as a page does. The rule is `withRefusals(pick, refusals(scene, dragged))`
  (additive), which a page's host also aims `resolvePlace` with. The host contract gains `[data-drag-refusal]` (the
  refusal shown at the pointer, by id). Rows changed with it: **C25** and **P13-kinds** (a panel over a group-only bar
  is refused, the release is home, the refusal shows); **C27** and **P11-a-float-never-covers-chrome** let go just under
  the bar, where nothing refuses, and keep their check that the float lands clear of it. **R4-band-at-a-boundary**
  reaches its "out" point from the content, where nothing is shown, so it reads the geometry alone: holding a shown gap
  a band's width past its hit is the drag intent's rule, covered by `@n-uf/motion/drag`'s tests.
- `./scene/cases`, **three rows on a bar's zones** (R6, additive): a toolbar dropped in a bar's start zone lands
  leading after the toolbars there, in the center zone at the bar's true center, in the end zone trailing before the
  toolbars there.
- `./scene/cases`, **four rows on the window's edges** (P16, additive): in a flush window, a panel rested over the float
  and then at the window's first or last px lands in a new outer column (the float never holds the window's edge); one
  let go 9 px in, with hand folds riding, lands in a new outer column too; one alone in its column, rested over its own
  column, goes home.
- `./scene/cases`, **`resizeStep`** (additive): a `resize` gesture as a pure step (`resizeStep(scene, start, layout,
  gesture)` gives the scene and the loaded scene after it: an edge's size, an item measured again, the window's size), so
  a page's case host plays it as the reference host does. The reference host uses it.

## 26.11.31

- `./scene`, fixed: **a float that already covered a bar grew over it when resized.** `fitResize` stopped a growing edge
  at the nearest obstacle beyond it, and skipped one the float already overlapped, so a float with no clear place at its
  size (a short window, a tall `floatMin`) that lay 8 px over a toolbar went on over the bar, the chrome or a docked item
  when its top, or any edge, was dragged outward. An edge that lies inside an obstacle now stays where it is drawn
  (`"docked"`): a resize never covers more than the float did, and a float clear of everything stops at the obstacle, as
  before. The property test covers both (no float overlaps a bar, chrome or docked item after `resize`; a covering one
  covers no more).
- `./scene`, **an edge's items in order** (additive): `SceneEdgeLayout.items`, the ids the layout draws for the edge in its
  stack order: the zones in order (start, center, end), then the order within each zone. An item in the » menu keeps its
  place (`menu.items` names those), a rail tab is listed, a closed item is left out; a column folded into its rail or
  riding lists its members in zone order. Nothing like it existed (`stack.items` is the solver's, in stack-local px and
  not meant for hosts), so a host sorted rects; it no longer needs to. `mapLayout` in `./scene/cases` maps it with the
  host's ids.
- `./scene`, **`stops()` is remembered per scene** (no API change): a scene is an immutable value, so the stops of an item
  of one scene object with the same options are solved once; asking again (a menu redrawn, a kit asking on every render)
  costs a lookup. A `WeakMap` keyed by the scene, then by item and options (by value, `previous` by identity). Each call
  still returns a new array, over the same targets. A first call costs what it did (the solves are one per slot, and an
  item's slots are its own, so a `stopsForAll` could share only the scene's own solve).
- `./scene`, **why an item is folded** (additive): `SceneItemLayout.foldedBy`, `"hand" | "auto"`, set from the scene's own
  state, never inferred from rects. `"hand"`: the item's `from` is over 0 (`fold` sets it), whatever else gave way after;
  `"auto"`: it gave way, a form below the one it started in, by length or width (a header, an icons form, a » menu entry, a
  rail segment of a column folded by give-way; `"auto"` is the word `folded` already uses for give-way). Absent for an item
  in its first form, a closed one, and the form an icons-only edge gives its items. A float is only ever `"hand"`. A host
  shows "Expand" for `"hand"` only. `folded` still names the item's column.

## 26.11.30

- `./scene`, fixed: **an occupied rail offered the same move twice.** With a side's tiles width-folded and an item dragged,
  `rail:left:0` and `rail:left:1` landed identically (a rider bar at the top), so `stops()` listed two identical "Move to"
  entries. Rail stops that land the same are now one stop, wherever their lines lie (the same-move merge slots already
  had, which compared lines); the stop that stays spans both.
- `./scene`, fixed: **flush windows lost the new outermost column on an occupied side** when a kind's rail strip is on
  (`Scene.railDrop`): the strip owns the window's edge, which was all the line for a new outermost column had, so only
  the inner lines remained (an inset window kept a sliver beside its padding). That line now lies just inside the strip,
  as an empty column's drop strip already does (laid after the strip, so it owns what the strip and the other targets and
  refusals leave); it is in `stops`, so a host's "Move to ›" reaches it.
- `./scene/cases`, **a host's id map** (additive): `CaseHost.ids` / `AsyncCaseHost.ids`, a row's item and edge ids to the
  host's (`{ views: "panels", tools: "commands" }`). The runner hands the host its own ids (the scene, the gestures,
  `stops`, `itemSelector`) and maps the layout, the stored form and the stops back before comparing, so the rows that
  name control groups run on a host that names them otherwise. One function does both ways: `mapScene`, `mapGesture`,
  `mapLayout`, `mapStored`, `mapPlace` with `idRenames(ids)`; a map that sends two row ids to one host id throws.
- `./scene/cases`, **the runner clamps the pointer into the stage** (the host contract, now the runner's too): a `move` to
  a `point` reaches the host clamped into the stage (the row's `settings.stage`, or the window after a `resize`), so
  every host plays the same point. C17's text says what the clamped point picks.
- `./scene/cases`, **`CaseRow.requires`** (additive, type `CaseRequires`): what a row's scene needs of the host's window,
  for a host's suite to skip or mark the row: `hitBand: "default"` on C7 and P5-neighbour-half-facing-it (an open panel's
  body is no drop place), `rails` on P9-to-the-other-rail. **P9-to-the-other-rail changed:** its scene is now 600 px wide
  with Findings folded by hand, so both rails show at the start (at 700 px no right rail was drawn). The rows' docs say a
  window row's stage is the window's body, canvas padding inside (README, `WINDOW_A`, `WINDOW_B`).
- `./scene`, fixed: **an occupied rail's stops were a dead band** when lifting the item reopened the column that was
  folded by width into that rail (flush window, rails on both sides, `handFold: "ride"`, no `railDrop`): the stops landed
  only in the rail, so the item riding over the reopened column made every stop a `no-room` refusal and the rail had no
  targets. A rail that shows now offers its stops by the one rule the rail strip uses, wherever the item ends up
  collapsed at that side (its tile, a rider bar, or a header); the slot is that landing, and the stops split by the
  halves of the rail's tiles, to the window's edge. A rail with none showing is unchanged. README: draw `refusals()`
  as well as the targets, so a refusal never looks like a dead band.
- `./scene/cases`, **two `CASE_GROUPS` titles reworded** (data only; the group ids `bands` and `gestures` and every row
  id are unchanged): "Gap bands, refits and slots" is now "Gap hit areas, refits and slots", and "The kits' panel
  gestures" is now "Panel gestures".

## 26.11.29

- `./scene`, **rail docking per item kind** (additive; a kind with no policy targets exactly as before):
  - **`Scene.railDrop`**: per kind (the scene's own kind strings), a **`RailDropPolicy`**: `railStripWidth` (default
    the rail's drawn width, at least `RAIL_STRIP_MIN`, 24; 0 turns it off), `railVisibility` (`RailVisibility`:
    `"whileDragging"`, the default, `"always"`, `"never"`, which turns it off; `RAIL_VISIBILITIES` lists them),
    `magnet` (default `DEFAULT_RAIL_MAGNET`, 6 px) and `floatNearEdge` (default true).
  - Each side whose rail takes the kind gets one drop strip at the window's side, even while the rail is empty:
    `rail:<side>:<ring>` targets with `arm: "dwell"` (spring-loading, armed by the drag intent's dwell), `armedHit`
    (the strip grown by the magnet) and `strip` (the rect to draw). The strip owns its rect, home's included; an empty
    column's drop strip moves just inside it. `Target` gains `arm` and `armedHit`, `SceneTarget` gains `strip`.
  - **The side's rail is one concept.** On a side with no declared rail (`Scene.rails`), it is the side's outermost
    column that takes the kind in its start zone ("the column drawn as a rail"): `moveTo(scene, id, { kind: "rail",
    side, ring })` now docks the item at the end of that column's start zone as a collapsed header (folded by hand; a
    rail tile once nothing there sets the width; it was a no-op there), and `stops` lists it for "Move to › Rail".
  - **The strip means "collapse it at this side"**, on every side whose rail takes the kind, whether a rail is drawn
    or not: the drop is `moveTo` that side's rail, landing wherever the scene shows a collapsed panel there (a rail
    tile; under `handFold: "ride"` a rider bar over the side's open column; a header). The slot is that landing.
  - `floatNearEdge: false` keeps a float's landing clear of every strip.

## 26.11.28

- Notes for hosts:
  - The outermost new-column line reaches its full 34 px only into space no edge owns. Where an open column lies
    at the window's edge, its drawn rect owns the space, so the line ends at the column (about 18–24 px).
  - A home target's `hit` is the item's own place. Its other `hits` pieces (e.g. the rest of a rail) may be larger.

- `./scene`, fixed: **a rail stop with no slot that lands owns nothing.** Under hand folds that ride, a panel dropped on
  the rail while its side keeps an open column rides over it, so every rail stop is refused; the stop still held the
  outer 10 px at the window's side, which in a flush window floated. The rail stop now takes its place only when one of
  its slots lands (home's counts); otherwise the outermost column line is laid from the window's edge.
- `./scene`, fixed: **a new column where the item's own column is, is home.** Dragging a panel alone in its column, the
  column lines about that column are the same move as home; they were offered as a `column:<side>:<ring>` target with
  place home, a 1–2 px sliver between home and the rail stop in an inset window. Their pieces now join home's slot (or
  `home:<id>`, as `hits`).
- `./scene`, fixed: **the panel-body cut removes drop places only, never refusals.** An edge that takes nothing (a
  thumbnail anchor) refuses its whole seen rect, its fixed item's open body included; that body used to be cut out as a
  panel body, so nothing covered it and the pointer there floated.
- `./scene`, **aim order** (below), clarified: home covers its neighbours' facing halves where the neighbours are
  **cards**, items whose bodies are drop places (toolbar groups, and panels under `hitBand: "middle"`). An open
  panel's body is no drop place: over it the pointer reaches only the bands at its ends.
- `./scene`, **rail titles** (additive; scenes without title forms lay out and target exactly as before):
  - **`StackForm.title`**: a `rail` form that draws the item's title (its name and count turned along the rail; its
    `main` is that length, measured by the host). Declared just before the item's tile `rail` form, the two are steps on
    the ladder in a rail: every item takes its title while the rail fits them all, and titles step down to tiles by
    priority, then age, coming back in exact reverse (`StackFit.steps`). In a column drawn as a rail and in a side's
    rail strip (`SceneRailLayout.stack` carries the strip's fit).
  - **`Scene.railModes`** (`{ left?, right? }`, each `RailMode`: `"titles"`, the default, or `"icons"`, which passes
    title forms over). **`setRailMode(scene, side, mode)`** changes it; **`railModeOf(scene, side)`** reads it;
    `storeScene` / `readScene` keep it (`StoredScene.railModes`). `RAIL_MODES` lists the modes.
  - **`SceneItemLayout.railTitle`** (`"left" | "right"`): the side an item drawn in its title lies on. The host turns it
    to read toward the content: the left rail bottom to top, the right one top to bottom, the count at the end.
  - `./stack`: **`StackInput.titles`** offers title forms; without it they are passed over (never started in, stepped
    into or grown back to).
- `./scene`, **the rail stop at the window's edge**: while no rail shows, the rail stop holds the outer 10 px from the
  side's outer edge (the window's, an inset's strip included; flush after the side's outside bars), and the outermost
  column line's zone starts where it ends. With an inset the inset's strip used to go to the column line.
- `./scene`, `fitResize`: the form's minimums stop only a shrink below the size drawn now (as `solve` lays it), every
  growing edge stops at obstacles (beating the minimum), and the rect goes through the clamp `solve` lays floats with,
  so `solve(resize(...))` draws exactly `fitResize`'s rect and the edges not dragged stay put. A float that already
  covers something (no clear place at its size) may move to a clear place once a resize opens one; the preview is still
  the commit.

## 26.11.27

- `./scene`, **a float resized by hand** (additive):
  - **`fitResize(scene, id, rect, moving)`** → `{ rect, limits } | null`: the one clamp a host calls per pointer move,
    in one pass. `moving` (`ResizeEdges`: `{ left?, right?, top?, bottom? }`) names the dragged edges; the others stay
    put. The size stays within `floatMin` (else the open form's minimums) and `floatMax`, the float in the floats'
    region (the stage less the inset at its left and right, its full height), and a dragged edge stops at what floats
    are kept clear of (a bar, a docked item, the chrome), so `solve` never moves the float off. `limits`
    (`ResizeLimit[]`: `"min"`, `"max"`, `"region"`, `"docked"`) says what bound it. Null for a toolbar group (sized by
    its forms) and a folded float. One exception to "the others stay put": a float that already covers something
    (`solve` notes `float-covers`, as it has no clear place at its size) may move to a clear place once a resize opens
    one. The preview is still the commit.
  - **`resize(scene, floatId, rect, moving?)`** commits `fitResize`'s rect (default `moving`: right and bottom) as the
    float's rect and the item's `floatSize`, so `storeScene` keeps it and the preview is the commit.
    `resize(scene, edgeId, size)` is unchanged.
  - **`SceneItem.floatMax`** (`Size`, optional, beside `floatMin`): `solve` lays a larger float at it, its top-left
    corner kept, and `fitResize` stops there.

- `./scene`, **aim order: a pointer over an item's half means before or after it** (hits change; ids, `after` and the
  API don't).
  - On every occupied edge the dragged item is taken out first; neighbouring gaps meet at the midpoint of the item
    between them (they met halfway between the gaps' lines). Over a remaining item's leading half the drop goes right
    before it, over its trailing half right after it.
  - Home covers the item's own rect and the facing halves of its two neighbours, a neighbour in another zone too. A
    slot of the same order in another zone keeps only the free stretch beside them; one with no free stretch is no
    longer a target, so `stops` lists it no more.
  - Fixed: dragging the last toolbar of a rail with the pointer just inside the top of the toolbar above it showed home
    (the slot at its own place) instead of the place between the two toolbars above. Home's line at the far end of the
    item's own place was laid into the stretch above it, which spread that stretch's lines evenly.
  - The items' halves win over a bar's or rail's thirds where they disagree; the thirds still decide between and
    beyond the items, and on empty zones and empty edges.

- `./scene`, **`readScene`: an anchor listed inside another edge's entry** (a store that kept page thumbnails in a side
  edge): that entry now says where and how big the anchor's own static edge (one that takes nothing, `accepts: []`) is. The edge moves to the entry's side
  (`setSide`) and takes its `size`; the anchor stays in it, and the other edge keeps its items and its own size. The
  anchor used to be dropped there.

- `./scene`, **an anchor folded by hand** (additive, opt-in): on an edge with `Edge.foldable: true`, `fold(scene, id,
  on)` folds a fixed item to its rail form and reopens it, as it does a panel, and `readScene` keeps a stored fold. Left
  out, a fixed item stays as it is: `fold` is a no-op for it and a stored fold is dropped, as before.

- `./scene`, **an anchor dragged to the other side** (additive): `Edge.moves: "side"` lets the user drag a static edge's
  fixed item (page thumbnails) to the other side of the edge's axis. `targets` then gives that item one target,
  `side:<other side>` (place `{ kind: "side", edge, side }`), over the place the edge takes there; its `after` is
  `setSide` and `use`, solved, so the preview is the landing. Its own place is home, and it never gets a gap.
  `targetId` and `parseTargetId` read and build `side:<side>`.

- `./scene`, **targets lie where the user sees things** (hits change; ids, `after` and the API don't).
  - Every hit is laid in one layout: the committed one, the dragged item in place. Lines, zone extents, ownership and
    bands come from it. They used to come from the layout with the item lifted, mixed with the one as it is now.
  - Each target's `after` is still the solved drop, so preview = landing. Where the lift would reflow a neighbour, the
    preview moves it under a fixed pointer; the hits stay put. Dragging the only panel of a column, the neighbouring
    column's gaps lie over its cards where they are drawn.
  - The gaps right beside the item's own place are home (the same move), never the float or another slot. The item's
    own column, when the lift would delete it, is home as a whole.
  - A bar's zone reaches over every card seen in it, so a card past its third is never refused by the next zone.
  - A panel's body no longer splits its column's tiling: the card's band beside the item meets the nearest slot past
    it. A body cuts only beyond half a band of each gap's line: a column's first gap under an empty bar's place band
    keeps its half band into the panel's body just past that band, local to its line (it used to be moved to the
    column's far end).
  - Slots that are the same move keep the home one (beside a closed member). An empty dynamic column in the scene no
    longer stops a drop back at home from counting as home.

- `./scene`, **reserved edge ids:** `column:<side>` and `rail:<side>` name a side's virtual edges (its column lines and
  its rail, as `SceneRefusal.edge` gives them). A real edge with such an id used to change targets. Now `solve`,
  `targets` (and so `refusals`, `stops`) and `readScene` throw a clear error for it. A stored column under such an id is
  dropped on read.

- **Fixed:** the new-column target at the window's edge.
  - The outermost column line (at a flush window's edge, or where the rail stop lies) used to have its band centred on
    the line. Half of the band lay past the stage. The rail stop's band then cut the part inside the window off from
    the line, and that part was refused as `no-room` although a column fits.
  - Now the band is laid inward: the rail stop keeps its 10 px at the boundary, and the line's band (`DEFAULT_HIT_BAND`)
    follows it. A point 28 px in from an empty or outermost side picks `column:<side>:0`, in flush and inset windows
    alike.
  - No column line's hit lies past the stage.
  - A stretch of a column line that another edge's band cuts off from the line is still that line's slot, one more
    piece of its `hits`, not a refusal.

- **Fixed:** `readScene` lost a stored column's tray. It made a column the user had created from its side's template
  without the template's `zoneAccepts`, so after a reload the column took any kind in any zone. Every column the Scene
  makes (a drop on a column line, `moveTo` a new column, `dockHome`, `readScene`) now comes from one helper and takes
  every template field.

- `./scene`, **`ColumnTemplate.hitBand`** (additive): takes the same values as `Edge.hitBand`, a number or `"middle"`
  (a drop on a card's upper half is the gap before it, on its lower half the gap after it). Columns made from the
  template take it: by a drop on a column line, by `moveTo` a new column, by `dockHome`, and read back by `readScene`. A
  dynamic column with no `hitBand` of its own reads its template's. The default is unchanged.

- **One pick rule, one id scheme** (what moved, what's deprecated; no id and no row changes).
  - **The pick rule moved to `@n-uf/motion/drag`'s `targetAt`.** `./scene/cases` takes it as an input:
    `createSceneHost({ pick })`, `resolvePlace(list, place, item, area, pick?)`, and an optional `pick` on
    `CaseHost`/`AsyncCaseHost` (type `PickRule`). The reference host exposes the rule it aims with as `pick`. Pass
    `targetAt`, so the reference host and a kit's drag intent agree on every boundary pixel.
  - **Deprecated: `pickTarget`.** It is only the default when no `pick` is given, now with `targetAt`'s tolerances: a
    rect holds its edges exactly (it used to accept 1e-6 px past them), and a zone's size is its pieces' width × height
    (it used to count a negative side as 0). A test holds the two equal. Removed with the legacy entries.
  - **Ids come from one module.** `./scene` exports `targetId(parts)`, `parseTargetId(id)`, `placeTargetId(place, item)`,
    `virtualEdgeId(kind, side)` and `TargetIdParts`. These build and read every `gap:`, `strip:`, `column:`, `rail:`,
    `home:`, `float:`, `none:` and `refuse:` id, so a host never splits strings, even when an edge id holds `:`. The
    ids themselves are unchanged. The legacy entries (`./panels`, `./targets`, `./stack`) keep their own ids until
    they are removed.

## 26.11.26

- Notes for hosts: every `SceneItemLayout` now carries `hidden` (an empty array when nothing is hidden), so a host that
  compares layouts as JSON sees every item change once. A column whose items are all closed keeps its give-way notes
  (e.g. `column-folded`) in `layout.notes` while nothing of it is drawn; read notes for the edges you draw.

- `@n-uf/placement/stack` and `/scene`, **forms carry what they hide** (additive). A toolbar's compact variants are
  more row forms between its full row and its next form, each at its own size (its "+N" cell counted) with
  **`StackForm.hides`**, the control ids it leaves out against the item's first form (any form may set it). The ladder
  is unchanged: variants are taken in order, give way by priority then age and come back in the exact reverse.
  **`SceneItemLayout.hidden`** is the chosen form's `hides` on every item (empty when none, or in a » menu); `form`
  already names the variant, so there is no separate field. `after()` previews the variant a drop lands in. A drop onto
  a title bar lands in a form of its first form's kind (the full row or a variant), read from the forms rather than
  from index 0. **Typing:** code that builds a `SceneItemLayout` itself needs `hidden`.

- `@n-uf/placement/stack`, **Changed: a growing fixed item (a title) holds its natural length first.** While the other
  items of its stack can still step to a form of the kind they are in (a toolbar's compact variants) or shrink toward
  their least, they do so before the title gives up any of its natural width; then the title shrinks, and after it come
  the steps that change a form's kind (icons, fold, the » menu), by priority then age. Room coming back is the exact
  reverse. In a title bar a narrowing window now steps toolbar variants (and shrinks toolbars) before the title, and a
  toolbar dropped onto a crowded title bar lands in its compact variant. `StackFit.need` is the forms' least with every
  growing fixed item at its minimum.

- `@n-uf/placement/scene`, **Fixed: a closed item is not a removed one.** A column whose items are all closed keeps its
  fold history (`column-folded` / `kept-folded` notes, at their place in the order) while they are closed, and when its
  items open again (`previous` being the layout with them closed) they come back with their ages and that history
  applies again: closing whole columns and opening them at the same width gives the layout from before the close.
  Items opened together keep their order among themselves. An item opened beside items that stayed open in its edge is
  still a request to show it (the newest there, its column weighed anew). A shrink isn't kept: a reopened column
  shrinks again by the usual order.

- `@n-uf/placement/scene` and `/stack`, **the Scene owns the whole window**. Nothing published is removed.
  - **What moved:** `fitFloat` and `FloatFit` are exported by `./scene` (the Scene fits its floats with it). `./scene`
    no longer reaches into `./stack`'s files: it uses `./stack` only as the edge solver, through its entry.
    `solve` and `targets` are split by phase into smaller modules; their results are unchanged.
  - **Deprecated in `./stack`**, each with its Scene replacement, until the next breaking release:
    `stackTargets`, `StackTarget`, `StackPlace`, `StackTargetOptions` → `targets(scene, id)` (`SceneTarget`,
    `ScenePlace`, `SceneTargetOptions`); `createStack`, `storeStack`, `readStack`, `StackState`, `StoredStack`,
    `StackRead` → `storeScene` / `readScene`; `stackFloatTarget`, `FloatTarget`, `FloatDrop`, `StackFloatTargetInput`
    → the `float:<id>` target of `targets()`; `storeFloats`, `readFloats`, `StoredFloats`, `FloatsRead`, `StackFloat`
    → the stored scene's floats (`Scene.floats`); `fitFloat`, `FloatFit` → the same names from `./scene`.
  - **Stays in `./stack`:** the edge solver, `fitStack` with `StackInput`, `StackItem`, `StackFit`, and the form
    vocabulary (`StackForm`, `CrossLimits` and the form helpers).

- `@n-uf/placement/scene`, **Changed: space ownership, refined** (the 26.11.25 target model's rules):
  - A refused place owns nothing against other edges: an edge owns its band only along the stretches its surviving
    slots tile (home's place aside), and a refusal takes only what every surviving target's tile and every other
    edge's drawn rect leave (within its own edge a refusal keeps its tile). So a panel
    can always become its own column beside the others: in a window with no inset and a side bar, an empty rail that
    would refuse the drop no longer hides the new-column target just inside the bar (`column:<side>:<ring>`); and an
    empty top bar whose zone holds only the dragged item's place no longer covers a column's top band.
  - A stretch is owned by what the user sees there; if the owner has no slot there, it refuses. Until a target shows,
    the host draws the layout as it is now, so an edge that moves when the dragged item lifts (a side bar pushed inward
    by a rail that empties) still owns where it is seen, unless another edge lies there once the item has lifted; what
    its own tiles don't cover there is its refusal, with its zone's reason. No stretch under an edge as it is now is
    left to the float.
  - Clipping changes a slot's shape, never who owns it: whatever is left of a slot's tile is the slot's. A target left
    in pieces has **`hits`** (every piece; additive, optional on `Target`), `hit` the largest piece for hosts that
    read one rect. `pickTarget` (`./scene/cases`) tests every piece. Nothing of a slot's own room is refused any more.

## 26.11.25

- `@n-uf/placement` (root), **one geometry** (additive): the rect math every entry shares is the root's: `EPS`,
  `PLANE`, `area`, `overlaps`, `contains`, `clamp`, `subtract` (a rect less another, as disjoint rects), and the hit
  sizes `COLUMN_REACH` and `RAIL_EDGE`, next to `rect`, `overlap`, `clampInto` and `centre`. The **`Target`** type
  (a drop target's shape) is the root's too. **What moved:** `Target` from `./targets` (which still exports it) to
  the root; `COLUMN_REACH` and `RAIL_EDGE` from `./panels` (which still exports them) to the root; the private copies
  in `./scene`, `./stack`, `./panels` and `./targets` are gone. Nothing else changes.

- `@n-uf/placement/scene`, **Changed: one target model**. `targets` and `refusals` come from one
  generation: edge → zones → slots → tiles, then one ordered filter (accepts and zones, fit, clipping, `blocked`). Every
  point of an edge that takes the dragged kind is one target or one refusal of its own zone (a property check over
  generated windows: no hole, no overlap, no other zone, the item's own rect only home, every slot its landing).
  `targets`, `after`, `refusals`, `stops`, `SceneTarget` and the priorities keep their shape. Some ids change, as
  listed below; no id is given twice by one call. What changes:
  - A zone's extent is where its items lie: the thirds of a bar, a compact rail or a side toolbar bar (compact bars and
    rails too, now); the solver's spans where items fill the edge (a plain panel column is one zone, its whole length;
    a tray column its panels' span and its tray's).
  - Home's tile is the item's own interval: no ±12 px band, no 16 px kept per gap. A stretch with no slot of its own
    is refused, never home's and never another zone's: beside an item alone in its zone with the new reason
    **`own-place`** (there is room, but the zone's only place is the item's own), elsewhere `no-room`.
  - A refused slot is refused over its own tile; a zone may have more than one refusal: `refuse:<edge>:<zone>`, then
    `refuse:<edge>:<zone>:<n>`, numbered by where they lie along the edge (then across it), so an id holds from one
    frame to the next.
  - `strip:<edge>:<zone>` names a slot only on an edge with no members at all. On an edge that draws nothing but holds
    closed members (or the dragged item's own place), every slot keeps its `gap:<edge>:<zone>:<at>` id.
  - A place that would move a fixed item of its edge (before a title, after the window controls) is no slot.
  - With no rail shown, the `rail:` strip is `RAIL_EDGE` px of `SceneLayout.railPlaces` (where the rail lands).
  - The column lines and the rail are edges like the others, tiled by the same rule: two column lines nearer than
    `2 × COLUMN_REACH` meet halfway; a column line or rail stop whose drop wouldn't land or fit, and any piece clipping
    cuts off its tile, is refused (`refuse:column:<side>:start`, `refuse:rail:<side>:start`, `no-room`) instead of
    being left to the float.
  - **Space ownership** decides where tiles meet: owned, then virtual, then overreach.
    - A drawn edge owns its rect. An empty edge owns only a thin band of its place, half the hit band (12 px), at the
      boundary where it would appear; so does the side's rail where none shows. The item's own place (home's tile) is
      owned before everything.
    - Owned rects rank in the order the layout lays edges out: an edge laid first, whose filling pushes the other, wins
      (outer before inner on one side, full bars before the sides, the rail before its side's columns). Between edges
      laid independently, a drawn rect wins over an empty edge's band.
    - A zone loses what an edge ranked before it owns, its panel bodies and its reserved rects before it is tiled; a
      zone left with no room offers no slot. Every slot that is offered keeps a hit.
    - A column line is where a new column would appear, so it owns a place band like an empty edge: half the hit band
      (12 px) in all, centred on its line, ranked where that new column would be laid (it wins over the inner column it
      would push, not over the outer one). Past that band its tile takes only space no edge owns. Two columns that
      touch keep the line at their seam; a narrow column keeps its gaps in the rest of its own rect.
    - Overreach, the part of a tile past what its edge owns (the depth a column will have after the drop, an empty
      strip past its band, a compact rail's inward reach), comes last: it yields to the column lines and to every other
      edge's owned rect, and it stays a tile's only where it meets the owned part along its whole length. A compact
      rail's reach no longer covers the next column's rect.
    - Slots that are the same move (one line and one landing, or both putting the item back) are one slot, the lowest
      `at` keeping its id.
    - An overlay column is drawn on top, and what shows on top wins: an empty rail's place under an overlay column
      offers no `rail:` stop there, and a column line beside an overlay column yields to it.

  - Typing: `SceneRefusal["reason"]` gains `own-place`; an exhaustive `switch` over it needs the case.

  **Migration:** match refusals by `refuse:<edge>:<zone>` prefix and read `own-place` as "back to its place"; read
  `home:<id>` (unchanged, over the own rect) for "back to its place"; expect no target over a stretch beside a lone
  item, a refusal there instead; match `gap:<edge>:<zone>:<at>` for an edge that holds only closed members.

- `@n-uf/placement/scene`, **`SceneLayout.railPlaces`** (additive): where each side's rail lies, or would lie were one
  shown, for every side with a rail (`Scene.rails`): the shown rail's rect, else where a drop into the rail lands.
  `targets` reads it. Hosts draw `rails` (only shown rails, unchanged), never `railPlaces`.

- `@n-uf/placement/scene`, **Changed:** every empty edge's strip is by zone, as an empty bar's has been since
  26.11.19: `strip:<edge>:start|center|end`, by thirds along the edge (a side edge's or a compact rail's height), the
  item docking aligned in that third (top, middle or bottom of a side). It used to be one `strip:<edge>` landing at the
  start, so an empty rail took every drop at its top. Affected: left and right edges (static columns, column trays,
  side toolbar bars) and compact rails on any side. Only the thirds whose zone takes the kind (`Edge.zoneAccepts`) are
  strips; the others are refusals (`refusals()`). A kind still never opens an empty side column its start zone doesn't
  take (a group gets the rail, never a column of one toolbar). The strips keep every strip rule
  (clipped, clear of home, no sliver, preview = landing). **Migration:** match `strip:<edge>:<zone>` where a host
  matched `strip:<edge>`.

## 26.11.24

- `@n-uf/placement/scene`, **fixed:** `columnRoom` counts a side toolbar bar. A left or right bar that lays out an item
  never folds (unless it gives way), so its width (and the gutter after it, when it lies inside the inset) comes off the room before the
  column's minimum is tested, and the `no-column-room` note's `width` is the room left after it. Anchors and rails
  still don't count (they fold into the rail), nor do empty or all-closed bars. Layouts don't change. New
  **`isSideBar(scene, edge)`** (a side toolbar bar, by its kinds; `isOutsideSideBar` is it with `outsideInset`).

## 26.11.23

- `@n-uf/placement/scene`, **fixed:** a side bar outside the inset counts for the side's order only while it lays out
  an item. An empty or all-closed side bar draws as nothing, so the layout is the one without it: the rail stays at
  the window's side inside the inset (it used to land flush at the window edge, as if the bar were there). An empty
  top or bottom bar outside the inset keeps nothing from the inset either.

## 26.11.22

- `@n-uf/placement/scene`, **fixed:** `isOutsideSideBar` counts an edge as a side bar only when its side has a column
  template or a rail and the edge takes none of their kinds. On a side with neither, no edge is a bar, so a static
  panel edge there keeps its ring order instead of being laid outermost.

- `@n-uf/placement/scene`, **fixed:** with no rail shown, the `rail:` strip lies where the rail lands: flush after
  the side's outside toolbar bars, else at the window's side less the inset. It used to lie at the side's outermost
  edge, so with an anchor at the window edge and an inset it sat in the inset gap, off the rail it makes.

- `@n-uf/placement/scene`, **fixed:** home covers the dragged item's whole own rect, and no strip is a sliver. An
  empty bar's strip (or an empty edge's) keeps only what lies outside the item's own rect: the strip of the item's own
  edge, which the item alone fills, means home there anyway, and what is left of a strip under 1 px has no target (the
  item alone in a bar, lifted, could leave the bar's center third 0.67 px wide). The `rail:` strip (while no rail
  shows) is cut clear of the item's own rect too. Across an item's own rect no point picks a target that moves it.
  Affected: the outermost panel, when no rail shows, can no longer be dragged into its own side's rail (the strip lay
  over its own place); folding it there stays a menu action, or use `fold`.

- `@n-uf/placement/scene`, **fixed:** the order of a side's outer edges. From the window's side inward: the side's
  toolbar bars with `outsideInset`, the side's rail, its static column edges with `outsideInset` (anchors), the inset,
  the columns. A side bar used to land after the rail when the side folded into it; now it stays at the window edge and
  the rail lies inside it (the rail is the outermost *panel* edge). The kinds tell them apart, with no new option: a
  side bar takes something and nothing the side's columns take (`Scene.columns[side].accepts`), an anchor takes
  nothing (**`isOutsideSideBar`**). With no rail shown, the `rail:` strip lies past the side's bars too. On a side with
  no side bar the rail stays inside the inset, as before.

- `@n-uf/placement/scene`, **floated group orient and size** (additive, one default changed): a new
  **`SceneItem.floatOrient`** (`"row" | "column"`) picks the forms a float of it uses when the float names no `orient`;
  its default, **`floatOrientOf(item)`**, is the axis of the first form the item declares, so a toolbar group declared
  row first floats as a row (it used to float as a column). **`SceneTargetOptions.floatOrient`** overrides it for the
  drag's float target. With no `floatSize`, a float takes its first form's natural size along that orient
  (**`floatSizeOf`**), not 280 × 360; a form that grows (a panel's card) keeps `DEFAULT_FLOAT_SIZE`, so panels float as
  before. **Changed:** a float with no `orient` of an item whose first declared forms are its row forms is drawn as a
  row; give it `orient: "column"` (or `floatOrient: "column"`) to keep it vertical.

- `@n-uf/placement/scene`, **fixed:** `insetWhen: "docked"` counts only panel placements as docked: an open panel
  column or a rail showing panels (an item whose first column form is `open`, `header` or `rail`). A toolbar group in a
  side bar no longer brings the inset back, so with every panel closed the content keeps the whole stage.

- `@n-uf/placement/scene`, **`Edge.outsideInset` on top and bottom bars** (additive): a full bar with it lies at the
  window's edge, full width, with the inset after it; the side edges run between such bars, an anchor through the inset
  beside them. Without it nothing changes.

- `@n-uf/placement/scene`, **fixed:** static edges keep their place. A new column (a `column:` or `rail:` target,
  `moveTo` with a column or rail place, `dockHome`) goes no further out than just inside the static edges outer to the
  side's dynamic columns, so a bar or an anchor at the window edge is never pushed inward. Column and rail places count
  rings as the side's edges lie (by ring, then by order, no ties), and `homeFor` gives a start column's ring that way.

## 26.11.21

- `@n-uf/placement/stack` (and so every Scene edge), **Changed:** growing back under `previous` is exactly the reverse
  of giving way, the » menu included. A fit now carries its give-way history, **`StackFit.steps`** (`StackStep { id,
  from, to, batch? }`, in the order taken; new type `StackStep`), and the next fit carries it on: room coming back undoes
  it from the last step (a batch into the menu comes out together, an item goes to the nearest earlier form that fits),
  and the first step that can't be undone stops all growth. At every length the way back holds what the way down held,
  ties broken by use included, whatever presses changed the ages since; an item made `kept` after its step no longer
  jumps ahead when growing, it comes back in step order. A `previous` without `steps` (built by hand, or
  by an older version) grows the old way. Affected: growing back under `previous`; about 700 of 3,000 seeded length
  chains now hold items further down at some step than 26.11.20 did (it let menu items out early, took a fresh fit that
  was a pure gain, and grew the newest used at growth time). Fits without `previous` are unchanged.

- `@n-uf/placement/scene`, **fixed:** `columnRoom` is answered as if the one column were open: under
  `insetWhen: "docked"` with nothing docked it counts the inset that column would bring, and a column folded whole by
  hand (and a template's floating items) counts at its open minimum, not as a rail. Layouts don't change; only
  `columnRoom` and its `no-column-room` note do.

- `@n-uf/placement/scene`, give-way priority (additive): **`SceneItem.priority`** and **`Edge.priority`** (its items'
  default). When an edge runs short its items step down their forms (row, wrap in a column, icons, then the edge's »
  menu) lowest priority first, ties to the one used longest ago; it adds to every one of the item's forms' `rank`
  (`./stack`), which is the mechanism. A kit reads each item's `form`, `formKind` and `inMenu`, and each edge's
  `menu.items` in order: it draws, never decides. Without priorities nothing changes.

- `@n-uf/placement/scene`, local targets (**Changed**): a target wins only where its own hit is. Home is offered only
  over the item's own place: its hit is the item's rect and half a band (`DEFAULT_HIT_BAND / 2`) each way along its
  edge, across the edge's full hit thickness, kept clear of empty-edge strips. Home never removes a gap: every other gap
  hit it would cover keeps at least 16 px of its slice (or all of it, when shorter), at home's end, or for one inside
  the item's own stretch at its own line beside the item's centre, which home always keeps. The rest of its gaps'
  slices goes only to the gap beside it in the same zone; with none there, that stretch has no target (the
  pointer shows nothing, a release goes home), never a "back to its place" preview far away and never a gap of another
  zone. Affected: drags of an item in a bar whose zone held only its own gap (that zone's whole third used to preview
  home), and items whose own rect lay outside their gap's slice (home now always covers them).
- `@n-uf/placement/scene`, **`refusals(scene, dragged, options?)`** (additive): `{ id: "refuse:<edge>:<zone>", edge,
  zone, hit, reason: "no-room" | "not-accepted" }[]`, the bar zones (by thirds) with no target and the side edges that
  don't take the kind, each hit cut clear of every target's hit. A host shows "no room here" at the pointer over one,
  with no slot anywhere; a release there commits nothing (the item goes home). New type `SceneRefusal`.

## 26.11.20

- `@n-uf/placement/scene/cases`, an async runner (additive): **`runCaseAsync(row, host)`** and
  **`runCasesAsync(rows, makeHost, { onResult? })`** play the rows on an **`AsyncCaseHost`** (a `CaseHost` whose `load`,
  `perform`, `layout`, `root`, `stored` and `stops` may return promises; `itemSelector` stays plain), so a kit's page can
  be driven from a browser runner with real pointer events and timers. They await each host call in the order `runCase`
  makes them, with the same checks (both play one list of steps). A failing `load`, `perform`, `layout` or `stored` is a
  failed result, as a thrown one is; a failing `root` or `stops` rejects `runCaseAsync` (and throws from `runCase`). A
  sync `CaseHost` works with both. `runCase`, `runCases` and `CaseHost` are unchanged.
- `@n-uf/placement/scene`, **`layout.columnRoom`** (**Changed**): with `contentMin` and a column, whether one column at
  its minimum fits beside the content's minimum. Anchors and rails don't count any more (26.11.19 counted the anchors'
  room): every column, an anchor included, can fold into its rail. A docked column counts whether or not its side has a
  rail. Before any column holds an item, the answer comes from the `Scene.columns` template: the larger of its
  `cross.min` and the least width the items it takes need, so docking a panel doesn't flip the answer. A host's narrow
  fallback (the sheet) reads it.
- `@n-uf/placement/scene`, `setSide` ticks no use clock, like every change: a host that moves an edge by hand calls
  `use()` on its items afterwards, as a drop does (documented, with a test).

## 26.11.19

- `@n-uf/placement/scene`, parity with the panels hosts draw today (Revisions 7 and 7b):
  - **`layout.columnRoom`** and the note **`no-column-room`** (`width`, `need`): with `contentMin` and dynamic columns,
    whether one column at its minimum fits beside the content's minimum and the anchors' room (an open anchor's width
    and gutter, a folded one's rail and gutter). A host's narrow fallback reads it.
  - **`Edge.outsideInset`**: an anchor edge (a side edge that takes nothing, a thumbnail strip) lies outside the inset
    and the gutter: at the window's side, the inset after it; inside the side's rail when one shows. It runs into the
    inset above and below only where no reserved bar lies on that side.
  - **`Edge.giveWay`**: a static side edge shrinks toward its minimum, then folds into its side's rail, in give-way
    order with the columns (by its items' ages). It is never deleted.
  - **`setSide(scene, edgeId, side)`**: moves an edge to the other side of its axis as its side's outermost edge (ring
    0); `readScene` moves a static edge stored on the other side.
  - **`Scene.insetWhen`** (`"always"`, the default, or `"docked"`): with `"docked"` the inset applies only while
    an open column or a rail is beside the content (an anchor alone doesn't count).
  - **Changed:** `handFold: "ride"` rides every column folded by hand, not only a one-panel one: each member a bar over
    the side's first open panel column (never over an anchor), stacked in zone order.
  - **Changed:** the side's rail is its outermost edge (it was placed just outside the first dynamic column).
  - **Changed:** floats are clamped into [pad, W − pad] × full height (the stage less the inset's left and right), and a
    float larger than that region is shrunk to fit it (they were clamped into the whole stage, never resized).
  - **`SceneItem.floatMin`** (`Size`): a float of the item is laid out at `max(floatMin, min(its size, the region))`
    each way. Without it a shrink stops at its form's own minimums (`cross.min` across, `main.min` along). A float
    wider than the region at that floor keeps it and lies at the region's left edge, one taller than the stage keeps it
    at the stage's top and runs past its bottom; a folded float (its header form) keeps its height.
  - Typing: `SceneNote` gains `no-column-room`; an exhaustive `switch` over `SceneNote["code"]` needs it.
  - Affected: scenes with an inset and floats near its sides, scenes riding a hand-folded column of two or more panels
    (they went to the rail), and scenes with a static edge outside a dynamic column on a side whose rail shows.
- `@n-uf/placement/scene`, **fixed:** an item moved into a new column (`moveTo` with a column or rail place) kept
  only the start zone since 26.11.18; it keeps its own zone (`align` end or center) again where the new column takes
  its kind there, else the first zone that does.
- `@n-uf/placement/scene`, **fixed:** `homeFor` (and `dockHome`) took a new column that reused a pruned column's id
  for the item's home. A start column is home only while the column under its id holds one of its items; otherwise
  home is a new column at its ring. Static edges still match by id. Conformance row `P14b-dock-after-a-column-id-is-reused`.
- `@n-uf/placement/scene`, bar alignment zones (**Changed**):
  - A horizontal bar's targets are picked by thirds: the left third is the leading (start) zone's, the middle the
    center zone's, the right the trailing (end) zone's, the nearest of the zone's gaps within. An empty bar's strip is
    three targets, `strip:<bar>:start`, `strip:<bar>:center` and `strip:<bar>:end` (was one `strip:<bar>`).
  - A title bar (a bar with a fixed item that grows) is a constrained host: a toolbar there must land in its first
    form, nothing in the bar may change form for it, and the title keeps its natural width (26.11.18 let it shrink to
    its `min`); otherwise that zone has no target and no slot.
  - In a title bar the zones are laid with the title at its natural width: a leading toolbar sits right after the
    title's natural rect, trailing ones right before the end items, and a center one at the bar's true centre when that
    is clear of both, else centred in the free span between them. The title takes the spare room only when nothing
    follows it in its zone.
  - Affected: bars' hits (a pointer in a bar's middle third now always offers the center zone, unless the toolbar
    doesn't fit there in a title bar), empty bars' strip ids, and the layout of title bars with a toolbar after the
    title (the title no longer grows between them).

## 26.11.18

- `@n-uf/placement/stack`: **`StackForm.wrap`** (`{ widths, row, gap?, lead? }`, a form of the new group kind `wrap`):
  words in rows that wrap to the cross size the item gets, beside a lead cell (the grip) as a hanging indent. Its length
  is rows × `row`, its natural cross the one-row width, and it fits a cross size when some row width up to it leaves no
  row but the last with a single word; it is laid out at the widest such width, so fitting is monotone (a form that fits
  a cross fits every wider one) and `formCrossMin` is the narrowest width that fits. Give-way, fits, `previous` and growth use the computed length; under `ownCross` it is drawn as wide as
  its rows need. New exports `formMain`, `formCrossMin`, `formFitsCross`, `wrapLines`, `wrapRows`, `wrapCross` and
  `WrapSpec`. **`StackForm.grip`** (px) is a grip strip at a form's start along the stack. Additive: both are optional,
  and a stack without them fits as before.
  - **Type change:** `GroupFormKind` and `StackFormKind` gain `"wrap"`. An exhaustive `switch` over them needs a `wrap`
    case.
- `@n-uf/placement/scene`, the toolbar rules:
  - A `wrap` form applies only in a column edge, and the layout reports a wrapped item's `rows` and its `grip` rect
    (`SceneItemLayout.rows`, `.grip`). In a column drawn as a rail and in a float with `orient: "column"`, a group skips
    its `wrap` forms and shows its next form (icons) at its natural size (vertical means icons); an item with only
    `wrap` forms left is left out with the new note `no-vertical-form`. Affected: a vertical float of a group whose
    first column form was a `wrap` form is drawn as its icons.
  - **`Edge.compact`**: an icons-only edge (a thin rail of vertical toolbars along a window side). Items take only
    their `icons` form; one without is left out with the new note `no-icons-form`.
  - **`Edge.zoneAccepts`** (and `ColumnTemplate.zoneAccepts`): the kinds each zone takes, narrowing `accepts`. A panel
    column with `{ start: ["panel"], end: ["group"] }` has a tray of toolbars at its foot: a toolbar there takes only
    its `wrap` or `icons` form, never the menu, and the panels give way first. Gaps are offered only in zones that take
    the kind, and `moveTo` puts an item in a zone that takes it. A new column (a `column:` target, a `rail:` target, a
    `moveTo` column or rail place) is offered only for a kind the template's start zone takes, so a group never opens
    such a column. New exports `ZoneAccepts`, `zoneTakes` and `zonesTaking`.
  - **`dockHome(scene, id, start)`**: Dock, Put back and Reset position restore the start scene's fold too, so a
    "Move to › rail" followed by Dock brings an item back open; an item already at its home place (the only item of a
    dynamic column) takes the start fold in place.
  - **Changed** (targets), the hit tiling: an edge's gap hits split halfway between the lines of the gaps a drop fits
    in and together cover the whole edge, short items included (a bar of a few toolbars, a rail, a column's tray); the
    24 px band (`hitBand`) lies over an open item's body only. A compact rail's hits reach 24 px inward past it, except
    where a column's gap is. A hit lies over a growing fixed item (a title) and lands in the nearest gap, never over a
    fixed item that doesn't grow (controls, a readout) or chrome; a slot never covers a fixed item's reserved rect.
    Another edge's rect trims a gap's hit: one across from the edge (a bar above a column) at the hit's end along the
    edge, one beside it at its side; the edges as they are now (not the dragged item's own) trim it at its side too. An
    empty edge's `strip:` hit lies inside the content and clear of overlay edges, so never over a docked edge or a
    panel's body (a compact rail's strip keeps its place at the window edge); a gap hit that spans it trims its ends,
    and it is dropped only when nothing is left (an empty outer bar lying on a non-empty inner one).
  - **Changed** (layout): a side rail shows a column's segments in zone order (start, center, end), as the column shows
    its items.
  - Affected, for scenes that set none of the new options (`wrap`, `compact`, `zoneAccepts`): gap hits on bars and
    rails are longer (they now meet halfway, also over the stretch beside a short item), bands over closed or folded
    items are gone, a title bar's stretch left of its controls and the text of a growing title take drops, columns'
    hits stop at the bars and columns around them, an empty bar's strip covers only the content (no longer the columns'
    tops; gone when an inner bar or an overlay column covers it), an empty column's strip stops at the bars above and
    below it, and a rail with center or end items orders its segments by zone.
    The layout of every scene is otherwise as in 26.11.17.
  - `SceneNote` gains the codes `no-vertical-form` and `no-icons-form`; an exhaustive `switch` over `SceneNote["code"]`
    needs them.
- New entry **`@n-uf/placement/scene/cases`**: the Scene's behaviour as data. `CASES` (conformance rows: a `Scene`, the
  gestures a user makes and the layout and DOM expected after them), `CASE_GROUPS`, `runCase` and `runCases`, the
  in-memory reference host `createSceneHost()`, the `CaseHost` contract (`load`, `perform`, `layout`, `root?`,
  `itemSelector?`, `stored?`, `stops?`), the gesture constructors `g`, `pickTarget` and `resolvePlace`, so a UI kit's
  suite and the lab run the same rows. A DOM check names an item with `item`, found with the host's `itemSelector(id)`
  (default `[data-dock-item="<id>"]`, `defaultItemSelector`). Pure data and logic, no DOM and no dependencies; a new
  `scene-cases` file in the build, checked by `check-dist` (every row runs on the built code).

## 26.11.17

- `@n-uf/placement/scene` exports `reservedRect(scene, layout, id)`: what a fixed item keeps clear of hits and slots.
- **Changed** (`@n-uf/placement/scene` targets): a fixed item that grows (a title filling its bar) reserves only its
  natural rect, placed by its zone, instead of its whole drawn rect. Gap hits may lie in the length it grew by, and the
  drop shrinks it toward its natural size (to its `min` if the room needs it), so a group moved out of a title bar can
  go back. No hit and no slot lies over the natural rect. Affected: bars whose growing fixed item filled them offered no
  gap in 26.11.16; they now offer one where a group fits.

## 26.11.16

- `@n-uf/placement/stack`, the cases a host with several kinds of item and a title bar needs. Additive: no rename, no
  removed export, no new required field, and an input that uses none of the new options gives the 26.11.15 fit and
  targets (`test/stack-compat.test.ts` checks it against a verbatim copy of the 26.11.15 solver and targets: 3,000
  fits with a chain of `previous` solves, 1,500 target lists, and the options at their defaults).
  - **`StackInput.accepts(item)`** (C25): `stackTargets` gives no target for a dragged item the stack doesn't accept.
    **`stackTargets(…, { allows(dragged, at) })`** leaves out the gaps it refuses. Item kinds stay the host's.
  - **`StackItem.fixed`** (C29, a bar's reserved room): never gives way (skipped as the victim, keeps its first allowed
    form, also across), counts toward the length, is never dragged (`stackTargets` gives `[]`), takes no part in
    `previous` growth, and has no drop slot inside it: the gaps before and after it stay, and its area is in no gap's
    `hit`.
  - **`stackTargets(…, { onlyFits: true })`**: a gap is offered only where the dragged item fits beside the others: not in
    the menu, no `overflow`, no new `too-wide`, no fixed item squeezed (in another form, shorter than its form's
    `main.min`, or narrower across than before the drop); a fixed item may shrink down to its `main.min` to make room.
  - **`StackInput.ownCross`** (C28, opt-in): an item in a group form (`row`, `stacked`, `icons`, `fold`) is drawn at its
    own `cross.natural`, clamped to the stack's and from its start edge; panel forms (`open`, `header`, `rail`) and the
    » entry still span, so every open panel fills the column, and hits and markers span the stack. The kind decides, not
    `setsCross`: a group's form that sets the cross size (the recommended column form for words, `stacked` with
    `setsCross`, then `icons`, then `menu`, no `row`) widens the column to the widest such group but is drawn at its own
    width.
  - Affected: none unless the options are used. The README has the recommended column forms for a group and a title bar
    example.
- **New entry `@n-uf/placement/scene`**: one model of a whole window, built on `./stack`. Additive: a new export path
  (`./scene` in `exports`, the tsup entry and the dist check); nothing else changes.
  - `Scene`, `Edge`, `SceneItem`, `SceneFloat`, `SceneLayout`. Edges are cut ring by ring (full bars, columns, between
    bars; overlay edges over the content), each a stack along its length with `forms.column` or `forms.row`; zones
    (`align`: start, center, end); fixed items that shrink and grow but never change form; closed items; a column with
    nothing setting its width is a rail of tabs (`railShowsClosed`); `Edge.size`, clamped to the widest open setter's
    `cross.min`; floats inside the stage, clear of docked items, bars and `chrome`, with `anchor`, `orient` and a bar form
    when folded.
  - `solve(scene, { previous })`: every rect; `previous` goes to each edge's `fitStack`.
  - `targets(scene, id, { previous, endReach, floatSize })`: `gap:<edge>:<zone>:<at>` where the item fits (kinds deny by
    default, no menu, no overflow, fixed items unmoved, hits clear of fixed items and chrome), `strip:<edge>` for an
    empty edge, `float:<id>` over the plane, `none:<i>` over `blocked`, `home:<id>`; each with `after(point, grab)`, the
    scene to commit and `solve` of it, so the preview is the result.
  - Pure changes `moveTo`, `floatAt`, `fold`, `use`, `keep`, `raise`, `open`, `close`, `orient`, `resize`; and
    `storeScene` / `readScene` (`StoredScene` v1, lenient, never throws, lists what it drops, no pinned field).
  - Panels as products have them (planned for the release after the bars): dynamic columns (`Edge.column`, made from
    `Scene.columns[side]`, deleted when empty, rings closed up), one rail per side (`Scene.rails`, `layout.rails`),
    column give-way by `Scene.contentMin` (shrink, then fold whole: unkept first, oldest newest use; held under
    `previous`), `handFold: "ride"`, `inset` and `gutter`; `moveTo` with `column`, `rail` and `float` places, `homeFor`;
    `column:<side>:<ring>` and `rail:<side>:<ring>` targets, own-place drops as homes, `stops`; stored columns
    (`column: true`). Two document windows' width thresholds are pinned in tests.
  - `Edge.hitBand` (`number | "middle"`; default 24 for columns, `"middle"` for bars): a column's gap hits are bands
    around the insertion lines, so a panel's body is no drop area for a group. Gaps on one line are one target.
  - A `content-changed` note (`{ from, to }`) whenever `content` differs from `previous.content`.
  - Under `previous`, a just-opened item counts as the newest (its largest form while it fits); `fresh` ids solve
    without `previous`. Folded columns unfold in the reverse of their fold order, to a fixpoint.
  - Targets: whole-scene C29 (no new `overflow` or `too-wide`, no fixed item changed or squeezed under its min,
    anywhere), hits clear of fixed items' drawn rects, no slot on chrome, no home for a floating item. The store clamps a
    float by its drawn size and never cuts it.

## 26.11.15

- **Fixed** (`@n-uf/placement/stack`, opt-in `fitStack(input, { previous })` only; a solve without `previous` is
  unchanged): growth under `previous` handed room to whichever item fitted, skipping one that couldn't grow, so a
  trailing group could open while a leading one that gave way after it stayed folded, and the result depended on resize
  history. Room now comes back in the reverse of give-way order, and growth stops at the first item that can't grow
  (highest rank first, then `kept`, then the newest used, then the earlier in the stack). Items in the » menu still come
  out together when only their leaving together fits, but only when that keeps the order. A pure gain still takes the
  fresh fit, and a wider stack still does. The docs no longer say results under `previous` are "never worse"; along
  successive solves, more room never undoes a growth. Affected: a grow under `previous` where the item next in that
  order can't grow but one behind it could; before, that one grew.

## 26.11.14

- `@n-uf/placement/stack`, the cases a toolbar needs. Additive: no rename, no removed export, no new required field, and
  an input that uses none of the new options gives the 26.11.13 fit, except in the three cases under "Changed
  behaviour". A seeded sweep of 4,000 inputs against a verbatim copy of the 26.11.13 solver
  (`test/stack-compat.test.ts`) checks it: every difference is one of those three.
  - **Type change:** `GroupFormKind` and `StackFormKind` gain `"fold"` (a group's handle with its own » in line). An
    exhaustive `switch` over `StackFormKind` needs a `fold` case; nothing else changes for typing. The solver treats it
    as an ordinary form: it keeps its place and takes its own `main` length; `menu` stays the shared » entry.
  - **Changed behaviour** (fixes the kits asked for):
    1. A give-way step goes only to the first later form that shortens the stack (a smaller `main.min`, the shared »
       entry counted when the form is `menu`). Forms of the same length or longer are skipped, with none shorter the item
       stays and the stack may report `overflow`. Affected: an item whose next form is not shorter than its current one
       (a `stacked` form as long as the `row`, a `fold` longer than the `icons` before it). Before, the item stepped
       into it.
    2. The menu: an item no longer goes into the menu alone when it is not longer than the » entry (a 24 px rail icon,
       the default 28 px entry), unless that shortens the stack. Items stuck that way go in together, in give-way order,
       as few as together shorten the stack (two 24 px icons for one 28 px entry); each one after that saves its whole
       size. Affected: a stack whose items end in a `menu` form that are at most as long as the entry. Before, such a
       step was taken whenever another item could still give way, so an item could end in the menu with room to spare, and
       one that nothing else could help stayed out.
    3. The pass limit: the old limit (as many passes as forms in all) could run out before a long run of cross-fit and
       give-way steps ended and return a stack that doesn't fit with no `overflow` note. It now counts twice the forms.
       Affected: such stacks only (none in the sweep).
  - **Opt-in via `strictCross`** (new optional `StackInput.strictCross`, default false): forms are never drawn thinner than
    their `cross.min` (default their `natural`), so a form that sets the cross size and has a `cross.min` over the limits'
    `max` steps down (an open panel with `cross.min` 120 in a bar with `cross.max` 40 becomes a header), never into the
    menu (`too-wide` if it is the last drawn form). Without it a form that sets the cross size is clamped to `max` whatever
    its `cross.min`, as in 26.11.13 (where `cross.min` already existed; a test holds that).
  - `fitStack(input, { previous })` (new optional second argument, `FitOptions`): keeps the forms of the previous fit while
    they still fit, so a change of `used` ages alone (a press on a header) reshapes nothing. Ages decide only who gives
    way anew (the length shrank, an item was added, a panel was opened). Growing never re-ranks: when the stack got
    wider across (a wider limit: a group that stepped to its stacked form for a narrow column returns to its row, a header
    folded to a rail by its `cross.min` to its header) the largest forms are tried again, as without it; when the forms
    kept leave more spare length than before (`StackFit.need`, optional and always set by the solver, is the length the
    chosen forms need) the fresh fit is taken only if it is a pure gain over them (no item further down, one further up),
    otherwise the kept forms grow back in the reverse of give-way order while the stack fits (so a badge losing a digit
    after a press moves nothing; an item goes back to the nearest larger form the stack fits with, even if that makes it
    shorter, and items in the menu come out together when only all of them leaving fits). Results under `previous` depend
    on history but are never worse: a shrink then a grow may end at a larger arrangement than a fresh solve. Growing back
    is meant for stacks of up to about 50 items (60 small menu items take about 9 ms). An item whose
    form at the kept index is of another kind starts over; one only
    re-measured keeps its place (smaller: room that grows the kept forms; larger: it gives way from them). A lowered `cross.min`, or any
    change of the forms' cross sizes, doesn't bring a form back under `previous`: solve once without it.
    `stackTargets(…, { previous })` solves every gap the same way.
  - `StackForm.rank` (default 0): the step taken is the one into the lowest-ranked form across all items; ties go
    unkept before kept, then the item used longest ago, then the later in the stack.
  - `StackInput.gap` (between neighbouring drawn items, the » entry included) and `StackInput.pad` (`{ start, end }`):
    both count toward the length and every rect includes them.
  - `stackTargets(input, dragged, { endReach })`: the first and last gaps' hits reach `endReach` px past the stack's
    ends. The marker's cross size is the stack's. No pointer hysteresis here: that is `@n-uf/motion/drag` (its band,
    and `placeOf` with `previous`). New export types `StackTargetOptions` and `FitOptions`.

## 26.11.13

- `@n-uf/placement/stack`, floats (new exports; `fitStack`, `stackTargets` and the stack's stored form are unchanged, and
  so are `./panels`, `./dock` and `./desk`). A float is an item above the pages, in the stage's own px (view space), so
  the pages scrolling under it never move it; it has no pinned flag.
  - `fitFloat(rect, stage, avoid?)`: the float's rect moved (never resized) inside the stage, then beside the docked
    items it would cover, at the nearest clear place; `FloatFit` has `rect`, `clamped` (also when a position that wasn't a
    number was replaced), `snapped`, `covers` (indexes into `avoid` it still covers; empty whenever a clear place exists,
    which it finds, and not empty only when the stage has none) and `searchCapped`. A float larger than the stage keeps
    its top-left corner on the stage's. The x's are tried nearest first and, for each, the stretches of y the rects
    block are merged and skipped. Measured in a test run on a laptop: about 100 `avoid` rects 0.1 ms, 300 a few ms even
    when no place is clear (6 ms median, 15 ms worst), 1,000 about 17 ms. A safety net stops the clear search after 3
    million rect tests and sets `searchCapped` (the place found may then not be the nearest, or a clear place may exist that was not found); with no clear place
    the least covered among the 2,048 nearest places is used.
  - `stackFloatTarget({ id, stage, size, avoid?, label? })`: a free, priority 3 drop target in the shape
    `@n-uf/motion/drag` takes, `kind: "float"`, id `float:<id>` (so it can't collide with `./desk`'s `"float"`; the
    toolbar `floatTarget` in `./targets` keeps its name), whose `hit` covers the whole plane, so a pointer past the
    stage's edge still hits it. `make(point, grab?)` gives the float's rect (clamped, clear of the docked items) for the
    preview and for the drop: one answer, so a drop past the edge lands clamped and never cancels. A gap's `hit`
    thinner than 8 px (twice the intent's 4 px breakthrough) can't take over from it.
  - `storeFloats` / `readFloats`: `{ v: 1, floats: [{ id, x, y, width, height }] }` in stacking order; never throws,
    drops what it can't use and lists it in `dropped`. `storeFloats` leaves out a float with a zero size or a bad number,
    and of a repeated id keeps the last readable entry (the one on top); `readFloats` does the same and words a bad
    version as the stack's reader does. It writes no `pinned`; one an old store has is read and ignored (listed as
    `pinned:<id>`), and the float loads as a plain float.
  - Exports: `fitFloat`, `stackFloatTarget`, `storeFloats`, `readFloats` and the types `StackFloat`, `FloatFit`,
    `FloatTarget`, `StackFloatTargetInput`, `FloatDrop`, `StoredFloats`, `FloatsRead`.

## 26.11.12

- New entry `@n-uf/placement/stack`: the items along one edge of a stage (a column or a row), each a panel or a control
  group with forms from largest to smallest. Pure, and not tied to `./panels` columns; `./panels`, `./dock` and `./desk`
  are unchanged.
  - `fitStack(input)`: one form, kind and rect per item. Every item starts in its largest form, or at `StackItem.from`.
    While the smallest sizes don't fit the length, the item used longest ago (unkept before `kept`, the later in the
    stack on a tie) takes its next form, panel `open` → `header` → `rail` → `menu`, group `row` → `stacked` → `icons`
    → `menu`; it doesn't go into the menu when that only lengthens a stack nothing else can shorten (`overflow`).
    Spare length goes to the forms that `grows`, shared by their natural sizes. The stack's cross size is the widest
    form that `setsCross` (a panel's `open`, by default), clamped, else the rail width (30).
  - Cross-fit: a form that doesn't set the cross size and whose `cross.min` (default `cross.natural`) is over the
    stack's takes its next form: a group alone is a rail of icons, a column with nothing open shrinks to a rail, and a
    header with a small `cross.min` stays in a narrower column. It never steps an item into the menu: the item keeps
    its last drawn form and a `too-wide` note says so. An item with no forms is left out (`no-forms`).
  - Result: `items` (`form` and `from`/`to` in notes are indexes into the item's forms), `cross`, `menu` (the » entry's
    rect and the ids in it) and coded `notes` (`form-down`, `to-menu`, `too-wide`, `no-forms`, `overflow`).
  - `stackTargets(input, dragged)`: a drop target for every gap (before each item and after the last; the dragged id is
    lifted out of the input first), in the shape `@n-uf/motion/drag` takes: `gap:<k>`, priority 2, `place`, `hit` (split
    at the items' middles, across as wide as the larger of the stack and the drop's fit), `slot`, `marker` and the full
    `fit` of the stack with the item inserted, so the preview is exactly the rect after the drop. `place.at` counts the
    input's items, not `fit.items` (which leaves out an item with no forms): look the dragged item up in it by id.
  - `storeStack` / `readStack` (`{ v: 1, order, kept, closed, used, forms }`): never throws, drops what it can't use
    (including the `__proto__` key in `forms`, an object with no prototype) and lists it; an id listed twice in `used`
    counts at its last place.
  - Exports: `fitStack`, `stackTargets`, `withItem`, `formSetsCross`, `storeStack`, `readStack`, `createStack`,
    `DEFAULT_RAIL`, `DEFAULT_MENU` and their types (`StackAxis`, `StackForm`, `StackItem`, `StackInput`, `StackFit`, …).

## 26.11.11

- `@n-uf/placement/panels`, drops into a stacked column at a position (opt-in; without it every target is what it was):
  - `DockOptions.at`: with `into`, the panel goes before the column's member at that index (counted with the panel
    lifted out; clamped; left out or not a number: the bottom). Into a tabbed column it is the tab's position.
  - `PanelTargetInput.stackSlots`: a stacked column also offers `into:<side>:<i>:<k>`, before member k, its area
    split at the members' middles; `into:<side>:<i>` keeps the part below the last member's middle. These targets
    carry `PanelTarget.marker`, the line where the panel's top lands after the drop (from the drop's layout; zero
    tall, the column's width). k counts closed members, which keep their place; only members shown get slots. Tabbed
    columns keep their one `into` target.
  - Typing: the `into` place gains an optional `at` (no new `kind`, so exhaustive switches still hold);
    `PanelTarget.marker?` is new. `homePlace(state, id, { stackSlots })` gives a stacked panel's `at`, and
    `keyboardStops` puts such a home at its position among the slots.

## 26.11.10

- `@n-uf/placement/panels`, bands and reserved room (all opt-in; a state and options without them lay out as before,
  and the store stays v1):
  - Bands: a top and a bottom dock (`options.bands`, `{ top?, bottom? }`, each `{ mode: "reserved" | "overlay",
    span: "between" | "full" }`). Its panels sit side by side and share its width (`kind` `"band"`, `edge`, `index`);
    a stored height clamped to `PanelDef.band` (default `BAND_SIZE`, min 120, max 480, natural 200). It folds as a
    whole, to one bar. `layout.bands` (`PlacedBand`). New: `Edge`, `EDGES`, `Place`, `Band`, `BandOption`,
    `PanelsState.bands`, `PanelsStart.top` / `bottom`, `dockBand`, `resizeBand`, `bandSize`, `bandHeight`;
    `open(state, id, { edge, height? })`; `Where` and `PanelPlace` gain a `band` kind; `PanelDef.sides` may name
    edges.
  - Height give-way for bands: `options.pagesMinHeight` (default 240). Reserved bands shrink, then fold to a bar,
    unkept before kept, policy order, bottom first on a tie, until the pages keep the min; then the overlay bands,
    together, until they leave the min of the pages uncovered. Notes `band-shrunk`, `band-folded`, `kept-folded` with
    `edge`; `pages-short` when the pages' rect is still under the min (overlay bands never cause it); `band-off` for a
    band on an edge the options don't enable.
  - Reserved room: `options.reserve` (`{ top?, right?, bottom?, left? }`) keeps px clear along the pages' edges for an
    app's toolbar; `layout.reserved` has the rects. `pagesMin` and `pagesMinHeight` count after it. An overlay band
    lies next to the reserve on its edge, on the pages' side, never over it.
  - Targets `band:<edge>:<i>` and `band:<edge>` (an empty enabled edge). The stored form carries `bands` (an optional
    v1 field).
  - Typing: `PanelKind`, `PanelPlace`, `Where` and `PanelsNote` gain members, and `@n-uf/placement/desk`'s `PresetId`
    gains `"docksFull"` (so `PRESETS` has a fourth key), so an exhaustive `switch` over them, or a `Record` keyed by
    `PresetId`, in a consumer needs the new cases.
- `@n-uf/placement/desk`: `docks` and `dockTear` get a bottom band (reserved, between the columns); a new preset
  `docksFull` (the bottom band full width). `DeskHint.bottom` starts the band; else the last def whose `sides` names
  `"bottom"`. `navigator` has no band. Because the band is enabled, `docks` and `dockTear` now always offer a
  `band:bottom` drop strip along the pages' bottom, even when the band is empty (a drop there used to be a float in
  `dockTear`, and no drop in `docks`).
- Known limit: with `pagesMinHeight` below about 100 px on a very short stage, a column can be shorter than its title
  bars, which then run past it (column bars were always a fixed `options.bar` tall). Keep the default 240, or at least
  a few bars' height, when bands are on.

## 26.11.9

- `@n-uf/placement/panels`:
  - Tabs: `Column.show` (`"stack"`, the default, or `"tabs"`) and `Column.active`. A tabbed column draws a strip
    `options.tabs` tall (new chrome size, default 28; `PlacedColumn.strip`); its active panel takes the rest and the
    others are `hidden`, each with its `tab` rect in the strip. It folds as a whole: its active panel folded shows only
    the strip, every panel folded goes to the rail (or rides). `showTabs(state, side, index, on)`, `activate(state, id)`
    (a use). A drop `into` a tabbed column adds a tab at the end and shows it, and so does `open` on a panel in one; a
    panel that leaves takes its `active` mark with it. With no `active` (or one that isn't there), the column shows its
    first panel that isn't closed.
  - Height give-way, opt-in: `PanelDef.height` (`{ min, natural }`). In a stack column where an open section has one,
    sections get their natural heights and the last open one the rest (never under its min); sections without one
    share what is left, never under a bar's height. The others' natural heights give way toward their mins first;
    still short of room, open sections fold to bars in give-way policy order (kept last, never the last open one, never
    one whose min is no more than a bar), note `section-folded`. It never writes `folded`. Columns without `height`
    defs are unchanged.
  - The stored form carries a column's `show` and `active` (optional v1 fields); an `active` that isn't in its column
    is dropped as `"column.active:<id>"`, an unknown `show` as `"column.show"`.
- New entry `@n-uf/placement/desk`: presets as data on `./panels` (`docks`, `dockTear`, `navigator`; `PRESETS`,
  `presetLayout`, `presetTargets`, `presetDrop`, `presetInput`). It imports only `./panels`' public index (a guard test
  holds it to that) and carries no titles, words or toolbar wiring. `./dock` is unchanged.

## 26.11.8

- `@n-uf/placement/panels`:
  - Folded floats: a float folded by hand lays out as a title bar (`kind` `"bar"`, `folded` `"hand"`) at its own x, y
    and width, `options.bar` tall, clamped as a bar, pinned or not. It is still a float to targets and drags; a drop
    moves it and keeps its full size, and unfolding brings the full rect back (the stored rect never changes). A
    folded docked panel dropped on the float target stays folded: it lands as a title bar at its natural float size.
  - `options.fold`: `"rail"` (default, as before) or `"ride"`. Riding, a column folded by hand on a side that still
    has an open column becomes title bars stacked on top of the side's first open column (`rides`: its index), as
    wide as it; the open columns lie as if the folded one were gone, and its stored place and width are untouched.
    When every column on the side is folded, the side shows its rail as before. Give-way's folds always go to the rail.
  - `PlacedPanel` gains `floating` (open or folded float) and `rides`; `PlacedColumn` gains `rides`.
  - `pin(…, shown)` takes only the position of `shown` and keeps the stored size, so pinning a folded or clamped
    float keeps its full size.
  - A column too short for its bars gives its open panels a height of 0, never a negative one.

## 26.11.7

- New entry `@n-uf/placement/panels`: tool panels with string ids, as an app's side columns work. `./dock` is
  unchanged.
  - Model: `PanelDef` (width limits, float size limits, the sides it may dock on, whether it may float; no title:
    words are the consumer's),
    `PanelsState` (`sides` of full-height `Column`s from the outer edge inward, `floats`, `folded`, `kept`,
    `closed`, a logical `clock` of opened and used), `createPanels(defs, start)`.
  - `layoutPanels(defs, state, stage, options?)`: geometry and structure only. Each panel's rect, layer, `kind`
    (`column`, `bar`, `segment`, `float`), folded, kept and pinned flags; the columns; the rails; the pages' rect;
    notes as a `code` plus data (`column-shrunk`, `column-folded`, `kept-folded`, `pages-under-min`,
    `float-resized`, `float-clamped`). Options: `giveWay` (`{ order: "oldest" | "newest", by: "used" | "opened" }`,
    default oldest by use), `floats` (`"clamp"` or `"free"`), `floatVisible`, `pagesMin`, `view` (the page's offset
    and scale), and the chrome sizes `bar`, `rail`, `segment`, `railInset`.
  - Give-way shrinks every column toward its minimum, then folds whole columns to the rail: unkept columns first, in
    policy order across both sides, then columns holding a kept panel, only when the pages still don't fit. It never
    writes `folded`, so a wider stage brings a column back.
  - Floats clamp at layout time (the state keeps the stored rect) so their screen rect stays in the view at any
    scale: a pinned float where it is, an unpinned one as it shows at pan 0, so it still scrolls with the page.
  - Changes: `open`, `close`, `focus`, `toggleFold`, `keep`, `dock`, `float`, `pin` (with `shown`, a clamped float
    pins where it shows), `resizeColumn`, `resizeFloat`, `liftPanel`. Opening, focusing, moving, resizing and
    unfolding are uses (they move the `used` clock). `samePlaces(a, b, defs?)` compares widths as laid out;
    `columnWidth(defs, column)`.
  - Targets: `panelTargets(input)` (`column:<side>:<i>`, `into:<side>:<i>`, `rail:<side>`, `float`) in the shape
    `@n-uf/motion/drag` takes, each with a structured `place` and no words; a place the panel may not take and its
    own place are no targets. `panelDrop(input, target, point, grab)` lays out a drop. `homePlace`, `panelStops`.
  - `storePanels(state)` / `readPanels(data, defs?)`: a versioned stored form (`{ v: 1, … }`); reading never throws,
    drops unknown or repeated ids and clamps to the defs. Version 1 only gains optional fields: a field the reader
    doesn't know is skipped and listed in `dropped`.
- `@n-uf/placement/targets`: `keyboardStops` also takes panel targets (with `{ home: { place, state }, floats? }`)
  and gives panel stops in reading order.

## 26.11.6

- `@n-uf/placement/targets`:
  - `keyboardStops(targets, { home?, floats? })`: a group's places in one list in reading order (hosts title, top,
    left, right, bottom; zones start, centre, end; each insertion point in order), with its own place as a `home`
    stop when given and floating last only when asked. Each stop has the target id, a label, its place and the
    arrangement a move there makes: one list for the arrow keys and a "Move to" menu, no parsing of target ids.
  - Host targets carry their `slot`: the group's rect in the host once it lands there. `hostAfter(arrangement)`
    says where the host is then, when it grows or appears; default: as it is now.
  - `allows(group, place | "float")` in `hostTargets`' input: a place it refuses is no target. Its `place.index`
    counts the groups there without the dragged one (as `insertGroup` does). For floating, the same rule decides
    whether you add `floatTarget` at all: `...(allows(g, "float") ? [floatTarget(input)] : [])`.
- `@n-uf/placement/toolbar`:
  - `HostSpec.keep`: a per-group keep priority (default 0). When room runs out, a lower keep collapses first;
    among equal keeps the trailing end still goes first, so a primary group at the end can stay open. `HostSpec`
    takes the group id type.
  - `storeArrangement(arrangement)` / `readArrangement(data, groups?)`: a versioned stored form (`{ v: 1, hosts,
    collapsed, floating }`). Reading parsed data gives `{ ok: true, arrangement }` or `{ ok: false, error }`, never a
    throw: an unknown version, a missing host or zone, a value of the wrong kind, a group in two places, an unknown
    group. An arrangement lacking some known groups reads fine; place those with `resetGroup` or `dockGroup`.
- New exports: the types `FloatTargetInput`, `Allows`, `KeyboardStop`, `KeyboardStopsOptions` and the constant
  `HOST_READING_ORDER`. `ToolbarTarget.slot` is a required field, so hand-built targets (fixtures, mocks) add it.

## 26.11.5

- `@n-uf/placement/targets`: `paneZone(rect, point, previous, options?)`, a pane's five drop zones: the centre
  rectangle (34 % of each axis, at least 24 px, its edges snapped to the device-pixel grid) or one of four edge
  trapezoids from the corners. The previous zone holds for 6 px past its boundary. `paneCentre` gives the centre's
  rectangle (to draw the zones); `PANE_ZONE_DEFAULTS` and `PANE_EDGES` (the tie-break order) come with it. It fits
  `@n-uf/motion/drag`'s new `placeOf(target, point, previous)`: the zone is the place, and a zone that takes no drop
  answers null. Ported from hypr-tiling's engine.
- Fix: `sameArrangement` compares the collapsed groups and the floating groups' ids both ways, so a repeated group on
  one side no longer passes for a different group on the other.
- The README lists all fifteen layout note codes; every code has a test.

## 26.11.4

The first release: where things go, as pure functions over plain data. No DOM, no framework, no motion, no
dependencies.

- `@n-uf/placement`: `Rect`, `Size`, `Point`, `rect`, `overlap`, `clampInto`, `centre`, and `positionPopup` (anchor,
  gravity, offset, then flip, slide, resize per axis) with the `BELOW_LEFT` rule.
- `@n-uf/placement/dock`: `createDesk({ panels, docTitle?, start, opened? })` gives the nine desk constructions as
  presets (edge docks with the bottom dock between or full width, one tiling tree, navigator + inspector, a
  scrolling strip, drawers, palettes over or around the documents, edge docks + tear-off). Each is a pure layout:
  state, stage size and options in, a placed rect per item and notes on how it gave way out. A note's `code`
  (`bottom-folded`, `dock-folded`, `sections-folded`, `tiles-float`, …, with `side` and `items` where they apply)
  is the contract; its `text` may change. Also exported: `DEFAULT_OPTIONS`, `LAYER`, the gap `G`, the item keys
  (`panelKey`, `docKey`, `idOf`, …), `draggable`, `stripGeometry`, and the state changes `withDocs`, `touch`,
  `toggleFold`, `toggleClosed`, `withActive`, `liftOut`. Panel and document ids are numbers; item keys are strings.
- `@n-uf/placement/toolbar`: arrangements of groups in five hosts and three zones, or floating (`insertGroup`,
  `withoutGroup`, `floatGroup`, `dockGroup`, `resetGroup`, `moveToHost`, `moveBar`, `toggleCollapsed`);
  `layoutHost` (zones along the host, the centre centred, trailing-first collapse to handle and », an optional
  centre minimum counted in the need); `insertions` (before all, between, after all, empty zones); `isOwnPlace`
  and `sameArrangement` (field by field, whatever order the zones were written in). Group ids are the consumer's
  strings.
- `@n-uf/placement/targets`: drop targets in the shape `@n-uf/motion/drag` takes. `deskTargets` and `deskDrop` for
  every construction (rails, dock slots, tree slots, strip columns, tab strips, corner stacks, free placement with
  edge snapping); `hostTargets` and `floatTarget` for toolbar groups (own place left out, returned as `own`).
