# @n-uf/docking: design

**What this page is.** The architecture of `@n-uf/docking` as it is built: what the library is for, how its parts fit, the rules a consumer can rely on, and the public SDK entry by entry. The API contract is the package's exported TypeScript types (the files its `exports` map names); where this page and those types disagree, the types win. Code comments cite this page's sections by heading, for example "docs/docking.md, Lanes". The detailed behavior, with examples, is on [docking-reference.md](./docking-reference.md), which covers behavior; the exported types are the contract. The general layer it stands on is `@n-uf/placement` ([placement.md](./placement.md)). The rules a drag follows across the three packages (one layout per held place, home, growth as spare room) are stated once on [concept.md](./concept.md); every exported type and signature is listed on [sdk.md](./sdk.md).

## Rules a consumer relies on

Each rule names the test that pins it (paths under `packages/docking`). `pnpm check` in the repo root runs them all, with the type checks, the build check and the dependency rules.

| Rule | Guarded by |
| --- | --- |
| **The preview is the result.** For every target, `after.layout` equals `solve(after.state, { previous })`, and when the target has a `slot`, the slot is the dragged item's rect in that layout. | `test/targets.test.ts` (preview = result), `test/sweep.test.ts` (every target) |
| **Every point of an edge that takes the item is exactly one target or one refusal**, in the point's own zone, with no hole and no overlap. The item's own rect maps only to home. | `test/target-model.test.ts`, `test/target-model-2.test.ts` |
| **Nothing overlaps after a solve.** No two docked items overlap, each lies inside its edge, and each edge inside the stage. (An overlay bar that names `span: "full"` lies over the side columns by design.) | `test/sweep.test.ts` |
| **A press reshapes nothing.** Under `previous`, using an item, or any chain of presses, changes no rect and unfolds no column. | `test/sweep.test.ts` |
| **Giving way is reversible in exact order.** Room coming back brings items up the form ladder in the reverse of the order they gave way; at every length the way back holds what the way down held. | `test/fit-ladder.test.ts`; placement's `test/stack-previous.test.ts` |
| **The stored state round-trips.** `readDockState(storeDockState(state), base)` lists nothing dropped, stores to the same data, and solves to the same layout. | `test/changes.test.ts` (the stored form) |
| **States and layouts are values.** A clone of a state or a layout, or one stored as JSON and read back, gives the same dividers, resizes, targets and lanes as the original, and a state solved with its own layout as `previous` is that layout again. | `test/value-semantics.test.ts` |
| **Lanes are sound.** Each lane's stretches tile it in order from end to end; a spot's landing is exactly what its drop commits; spot ids are unique; spot ids survive the window growing. | `test/lanes.test.ts`, `test/lanes-landing.test.ts` (what a frame shows is what the drop commits) |
| **Away and back to the press point is home.** On a bar or a toolbar rail the item's own place is one landing for half a pitch around it. | `test/lanes-home.test.ts`, `test/lanes-landing.test.ts` |
| **Stretch positions are one rule.** `"free"` gives exactly what no option gives; each free stretch is one sliding spot flush from neighbor to neighbor, its drop lands at the pointer less the grab, clamped and snapped, with the neighbor unmoved, and a press, a ±6 px wobble and a release is home; `"pitched"` gives spots at a pitch instead. Bars and rails, start and end zones. | `test/lanes-stretch-positions.test.ts` |
| **A sliding spot's frame is its commit.** For any pointer and grab the rect a landing model's frame draws is the rect the drop commits (whole pixels, or a snap point). | `test/lanes-stretch-frame-commit.test.ts` |
| **One layout for the held frame and the commit.** For every held frame whose room is open, every item but the held one, the landing and the marks are `after(held)`'s, which is the release's commit (exactly, and after the store round trip); a float frame, whose room is not open, and the Outline mode draw the items at rest, with the float's landing still the commit's (the draw rule, "What a held frame draws"); a held lane's marks follow its edge as drawn there (decision 0002); no two lanes' guides overlap; a Near or entered lane shows its marks in the held place it names, a lane the screen doesn't draw in the layout that creates it; the corner's owner by reach switches exactly at reach. One named exception: a movable grower held on a bar is drawn at its natural length, and solving the state it lands in grows it ([decision 0005](decisions/0005-growth-is-spare-room.md)). | `test/one-layout-sweep.test.ts`, `test/drag-after.test.ts`, `test/lanes-held-commit.test.ts`; in the DOM, the lab's `one-layout-*` presets |
| **A snap point is keyed by what it commits.** A center dock landing a fraction of a pixel from a stretch's start keeps its own snap point and commits as a center dock. | `test/lanes-stretch-snaps.test.ts` |
| **Marks never cover an item.** No line, box or hatch lies over an item drawn on its lane or over the held item; a hatch is a cue inside its box, never a mark on a neighbor; an empty lane's marks are cut around every docked toolbar. One known exception: a growing fixed title's slack is free room for the marks, so a box lies over the title's grown part (see Marks). | `test/lanes-guides.test.ts`, `test/movable-grows.test.ts` |
| **A stretch is the room the drop makes.** Where a drop steps a neighbor down to a shorter form, the stretch runs from flush after its short form to flush before the next neighbor: one sliding spot over that whole room (pitched spots fill it under `"pitched"`), every start in it landing as aimed, and the landing stays at the hand along it; its box has a striped end facing the neighbor that steps down, naming it (`givesWay`), and a box where nothing moves, leaves or steps down is plain. | `test/lanes-stepdown-slide.test.ts`, the landing row `landing-step-down-room` |
| **The landing stays at the hand.** While a lane holds, the landing is the nearest landing in its lane to the pointer, within `max(48, g / 2 + 6)` px of it (`max(56, g / 2 + 6)` on the single frame before a hop); `g` is the gap along the lane between the facing edges of the two adjacent landings the pointer lies between, 0 over a landing. Over a docked item much longer than the held one, `g` is about its length less the held item's, plus a gutter: no landing lies inside it, so the landing trails the pointer by up to half that. | `test/landing-cases-hand.test.ts`, the landing rows (`moving.hand`); [decision 0001](decisions/0001-the-hand-rule.md) |
| **The landing rows and the conformance rows pass on the reference hosts.** | `test/landing-cases.test.ts`, `test/cases.test.ts` |
| **A drag fits motion's landing model.** `DockRegions`, `DockLane` and `DockSpot` are assignable to the shapes `@n-uf/motion/drag`'s landing model takes, and `DockDrag` to its `LandingGeometry`; the model's held places, releases, frames and guide refs are assignable back to `DockHeld`, `DockGuideFrame` and `DockGuideRef`. Motion has no mark shape: a mark is docking's alone. | `test/motion-contract.test.ts` |
| **Docking is pure and imports nothing from motion.** No DOM, no timer, no global clock, no framework; one dependency, `@n-uf/placement`, through its public entries. | `pnpm check` (the `docking-not-motion` and `docking-placement-entries-only` dependency rules, `scripts/check-dist.mjs` on the built package) |

## In one paragraph

Docking answers *where panels and toolbars dock*. A host describes a window as a **dock state** (`DockState`): a stage, **edges** along its sides (bars, rails, columns), **items** with **forms** that step down a ladder as room runs out, **floats** above the content, and rects the floats and drops **keep clear** of. `solve` turns the state into a **layout**: every rect the host draws. For a dragged item, `targets` gives every drop target with its **refusals**, each target carrying the state and layout a release there makes, so the preview is the result: it is the list of places for "Move to" menus, arrow keys and the conformance pick. A drag with a pointer is `dockDrag`: `lanes` arranges the same places as lanes of spots, and `dockDrag(...).after(held)` gives the one layout of each held place of the drag, which a held frame draws while its room is open (see "What a held frame draws") and a release commits. The landing model of `@n-uf/motion/drag` is the docking drag: it picks the held place a release lands, and `dockDrag` is the geometry it reads. Changes are pure functions from state to state, and `storeDockState` / `readDockState` keep a state across reloads. Each edge is fitted by `@n-uf/placement`'s general layer (`cutEdges`, `fitStack`, the form flags, `fitFloat`). *How* things move (the landing model's gates, springs, gliding) belongs to the sibling `@n-uf/motion`; the model imports none of it and composes with it through plain shapes: the landing model's geometry, and the drop-target shape.

## Contents

- [What docking is for](#what-docking-is-for)
- [How the parts fit](#how-the-parts-fit)
- [The dock state](#the-dock-state)
- [Solving](#solving)
- [Changes](#changes)
- [Targets and refusals](#targets-and-refusals)
- [Lanes](#lanes)
- [One layout: a drag's held places (`dockDrag`)](#one-layout-a-drags-held-places-dockdrag)
- [Host wiring](#host-wiring)
- [Storage](#storage)
- [The landing rows](#the-landing-rows)
- [Principles](#principles)
- [The SDK by entry point](#the-sdk-by-entry-point), then one section per entry: [root](#entry-root), [drag](#entry-drag), [storage](#entry-storage), [testing](#entry-testing)
- [Glossary](#glossary)
- [Considered, not part of the design](#considered-not-part-of-the-design)

## What docking is for

An application window is a set of places: bars along the top and bottom, columns and rails down the sides, panels that open, fold to a header or a rail icon and fall into an overflow menu, toolbars that move between bars, windows that float. Someone drags an item and wants three answers at once: where can it go, what will the window look like if it goes there, and why can't it go somewhere else. Docking computes those answers, and only those.

- **State in, rects out.** Everything is plain data and pure functions. A dock state is an immutable value: a change returns a new state (the same object when nothing changed), nothing is module-global, so two windows on a page are two states.
- **One owner for the window.** Every rule that spans the window (which kinds an edge takes, what floats keep clear of, what fixed room an item keeps, that the preview equals the result) lives in `@n-uf/docking`, which holds the whole window in one model. What one edge needs alone (its fit, its form flags, the edge cut, the float fit) is `@n-uf/placement`'s.
- **The host draws and measures.** The library never touches a DOM. The host measures its items, declares their forms as numbers, draws the rects it gets back, and feeds pointer samples to a drag intent.
- **Composition with motion without a dependency.** The landing model is the docking drag, and `dockDrag` is its geometry, a plain shape it reads as it is. A drop target from `targets` (`DockDrop`) is placement's `Target` (`id`, `priority`, `hit`, `slot`, and a few optional fields) plus the spring-loading and room fields (`arm`, `armedHit`, `opensRoom`, `roomHold`, `roomHit`) that only `@n-uf/motion/drag`'s drag intent reads, and it has the shape that intent takes, for the menus, keys and conformance pick that read the list of places. A rect has the same shape in all three packages. The pick rule (which target the pointer is over) and the landing model are motion's; where the conformance code needs them, the host passes them in (`createReferenceHost({ pick })`, `createLandingHost({ landing })`).

Nothing under `packages/docking/src` imports `@n-uf/motion`, its types included, so nothing in the built package does either. The package's one dependency is `@n-uf/placement`; `@n-uf/motion` is a development dependency only: the package's tests import it to drive the pick rule and the landing model and to check that the two fit (`test/motion-contract.test.ts`), and a host that does not use motion needs nothing installed.

## How the parts fit

```mermaid
flowchart LR
  host["Host: declares kinds, forms, limits; draws; measures"]
  stored[("Stored data")]
  state["DockState: plain data, immutable"]
  solve["solve(state, { previous })"]
  layout["DockLayout: rects, content, notes"]
  tg["targets / refusals / stops(state, item): the list of places (menus, keys, the conformance pick)"]
  ln["lanes(state, item, options): the places as lanes of spots, as seen"]
  drag["dockDrag(state, item, options): regions and after(held)"]
  model["Landing model (outside docking, in @n-uf/motion): picks the held place a release lands"]
  after["after(held): the dock state and layout a release makes (target.after(point, grab) for one place)"]
  chg["Changes: moveTo, floatAt, foldItem, markUsed, resizeEdge, ..."]

  host -- "builds" --> state
  stored -- "readDockState(data, base)" --> state
  state -- "storeDockState" --> stored
  state --> solve --> layout
  layout -- "the host draws these rects" --> host
  state --> tg
  tg -- "same generation" --> ln
  ln --> drag
  drag -- "regions, landingOf, spotsOf" --> model
  model -- "frame.held, release" --> drag
  drag --> after
  tg -. "built with" .-> chg
  after -- "after.state is the new state" --> state
  after -- "after.layout = solve(after.state, { previous })" --> layout
```

Every step between these parts is a pure function call. The state goes round the loop: a drop commits `after.state`, the host solves it with the layout it had as `previous`, draws the result, and may store it. The landing model reads the drag's geometry and gives back a held place; `dockDrag` turns each held place into its one layout. A pointer drag reads `lanes` and `dockDrag` (built from the same generation as `targets`); `targets` itself is the list of places for menus, keys and the conformance pick.

The code is layered the same way:

- `@n-uf/placement/stack` solves **one edge**: given items with forms and a length, it picks one form per item and places them; it also cuts the stage into bands and fits a float clear of what is docked.
- `@n-uf/docking` lays out **the window** with it and owns everything above one edge: the edges, rails, dynamic columns, floats, targets, lanes, changes and storage.
- `@n-uf/docking/testing` is **data and a runner** over the model: conformance rows that a host plays, and the reference hosts.

## The dock state

A `DockState` has a `stage` (the window's inner rect, px) and these parts.

**Edges.** A `DockEdge` lies along one `side` of the stage at a `ring` (0 is outermost on its side). Top and bottom edges are *bars* (their stack runs across); left and right edges are *columns* (they run down). An edge declares what it takes (`accepts`, deny by default; `zoneAccepts` narrows per zone; `zones` limits which of the three zones it has), the size across it (`cross`: `min`, `max`, `rail`), and its spacing (`gap`, `pad`, the » `menu` entry).

- A bar is `reserved` (it shortens the content) or `overlay` (it lies over the content), and spans the `full` width or lies `between` the side columns.
- A **dynamic column** (`column: true`) is made by a drop on a column line from the side's `DockState.columns` template, and deleted, its side's rings closed up, when it holds no item. A static column is the host's own.
- A **dynamic vertical side bar** (`sideBar: true`) is made by a drop on a vertical side-bar boundary (`sideBar:<side>:<ring>`: outer edge, seam between adjacent docked panel columns, or inner canvas-facing edge on `left` and `right` only) from the side's `DockState.sideBars` template (`SideBarTemplate`), and deleted, its side's rings closed up, when it holds no item. It counts as chrome under `contentMin.chromeWidth`, never folds into the side's rail, never counts against `sideColumnCap`, and stays visible when adjacent panel columns close, fold, or are pruned (adjacent dynamic side bars never auto-merge). Its virtual boundary lane slides along `y` (`LaneSlide` / pitched spots), and lifting the sole item of a dynamic side bar keeps that boundary lane's sliding live with the lift position as its `home` snap when `to - from >= STEP`.
- A **rail** (`DockState.rails[side]`) is a side's strip where folded columns show as segments. Without a declared rail, a column in which nothing sets the width is drawn as a rail. `DockState.railModes` says whether rails show item titles or tiles; `DockState.railDrop` gives each kind a drop strip with a dwell and a magnet. Tiles that don't fit in a rail go into a » at its end, by the same give-way as a bar's items (`layout.rails[side].menu`; an item in it reports `inMenu`).
- A **compact edge** (`compact: true`) is an icons-only thin rail of vertical toolbars along a window side.
- An **anchor** is an edge that takes nothing and holds a fixed item (a page-thumbnail strip); with `moves: "side"` the fixed item may be dragged to the other side of its axis.
- `giveWay` lets a static column or a bar shrink and fold as the content runs short; `hidden` and `showIn` keep an edge in the state without drawing it, or lend its items to another edge.

**Items.** A `DockItem` has a host-chosen `kind` (a string such as "panel" or "group"), its `forms` along a column and along a row (largest first, as `fitStack` takes them: a panel's `open`, `header`, `rail`, `menu`; a group's `row`, `stacked`, `wrap`, `icons`, `fold`, `menu`; what the model reads of a form is its flags, `body`, `folded`, `compact` and `menu`), and its state: `used` (an age: the larger, the more recent), `kept` (gives way after every unkept item), `from` (folded by hand when above 0), `closed`, `align` (its zone: `start`, `center` or `end`), `space` (free length kept on its zone's open side), `priority` (its give-way priority in its edge) and float sizing (`floatSizes`, a size for each orient, `floatOrient`, `floatMin`, `floatMax`). A `fixed` item is reserved room (a title, window controls): it never changes form, is never dragged, and no target covers it. A fixed item at a zone's anchor keeps its place against a drop; with `pushable: true` (a declaration of the state, never stored) a movable item dropped after it may push it inward, so the gap after a run of such cells (a state and a page cell at a title bar's end) is a stop. With `stepping: true` (also a declaration) a fixed item keeps only its place: it steps through its own forms (a `controlLadder`), folds and goes into its edge's » like a movable item with the same forms, while it is still never dragged and nothing lands between it and its zone's anchor, drawn or in the » (read from the order of ids).

**Floats, rects kept clear, blocked.** A `DockFloat` lies above the content in stage px, or follows a side or corner of the content (`anchor`, with an optional offset); `since` orders anchored floats, the last float in the list is on top, and `floatKinds` lists the kinds that may float. `keepClear` rects (`KeepClear`, the window's chrome) are kept clear of: by default floats keep clear and no target, slot or landing lies on them; with `for: "floats"` only floats do. An entry anchored to the content (`AnchoredKeepClear`, `{ region: "content", side, size, for, id?, minRegion? }`; `minRegion: { width?, height? }` makes it apply only while the content is at least that size, absent from the layout below it) moves with it: `solve` resolves it once the edges and the content are final, before the floats, into `DockLayout.keepClear`, and every reader takes it from the layout it names (the hits from the layout on screen, a drop's fit and floats from its `after`), since no input of a solve comes from that solve's own output. Nothing that sizes the content reads keep-clear rects. `blocked` rects are spots where a release cancels.

**Window-level knobs.** `contentMin` (the least the content may be, with a lower `chromeWidth` floor for toolbar chrome), `inset` and `insetWhen` (an item's own declaration `countsAsDocked` overrides which item counts as docked: `false` keeps a side strip from switching the inset on), `gutter`, `handFold` (`"bar"` or `"ride"`), three declarations that change how drops work: `foldedColumnDrop`, `sideColumns` and `barZones`, and `givesWayLast`, the panels that give way last.

**State and declarations.** A dock state holds two kinds of data. *State* is what a person changes: the order of items in edges, an edge's `size`, dynamic columns, each item's `used`, `kept`, `from`, `closed`, `align`, `space`, `floatSizes`, the floats, and `railModes`. *Declarations* are what the host re-declares each time it builds the state: kinds, forms, limits, templates, rails, `zoneAccepts`, `zones`, `foldedColumnDrop`, `sideColumns`, `givesWayLast`, `barZones`, `hidden`, `showIn`. Only state is stored.

## Solving

`solve(state, { previous?, fresh? })` returns a `DockLayout`: `items` (each item's `rect`, the `form` it took, its edge and zone, and flags such as `inMenu`, `tab`, `rail`, `folded`, `foldedBy`, `rows`, `grip`, `hidden`), `edges` (each edge's rect, size across, » `menu`, `items`, `tabs`), the `content` rect, `floats` in stacking order, `rails`, `railPlaces`, `columnRoom`, `keepClear` (the anchored keep-clear rects resolved, only for a state that declares one), and `notes`. The same state always lays out the same.

1. **The cut.** Reserved edges cut the stage from the outside in: full bars (top, then bottom, by ring), then the columns (left, then right), then the `between` bars. What remains is `content`. Overlay edges are cut from a copy of the content, so they lie over it without shortening it. The bars' and overlays' cut is placement's `cutEdges`.
2. **Each edge is a stack** solved by `fitStack` along its length. Items are taken in zone order; fixed items keep their form; closed items take no room.
3. **The form ladder.** An item starts at the largest form it may take (`from`). When the length runs short, one item at a time steps down to its next form that shortens the stack: an open panel folds to a header, then a rail icon, then the » menu; a group's row of words goes to stacked words or a wrap, then icons, then the menu. Who steps first: the lowest `rank` of the form it would step into (`DockItem.priority` adds to every form's rank), then unkept before kept, then the item used longest ago. Room coming back climbs the ladder in the exact reverse order; `previous` carries that history (`StackFit.steps`).
4. **Rail and size.** A column in which nothing sets the width is a rail; otherwise `DockEdge.size` (a person's drag) sets the width, clamped to the edge's limits and the widest open item's minimum.
5. **Zones.** When items leave spare length, start items pack from the start, end items from the end, and center items sit at the edge's middle, moved only as far as they must to stay between the other two. A **movable grower** on a bar (an item that isn't fixed, in a form that `grows`, on a top or bottom bar, a compact rail or a side toolbar bar; never a panel column, whose cards grow as before) takes its bar's free span: the zones are laid with every growing item at its natural length, then each free stretch (between two zones, or at an end with no zone there) goes to the movable growers in the zones beside it, shared by the growth the fit gave them. A start-zone grower takes the stretch after its zone, an end-zone one the stretch before it, a center one fills the stretches on both sides; a centered item that doesn't grow stays put. A grower's asked length on a bar (`DockItem.lengths.row`) is replaced by the free span: it only weighs the shares where two growers border one stretch. A growing title on such a bar keeps its natural length.
6. **Give-way by width and height.** While the content is narrower than `contentMin.width`, columns give way a tier at a time: first the columns holding no panel the host declared last (`givesWayLast`), then the ones that do. Within a tier, as before: the columns shrink toward their minimums, then fold whole into their side's rail, in give-way order, unkept before kept (the oldest first, the outer first). A column of the last tier gives nothing while a column of the first tier that can give way is still open (an anchor, a side toolbar bar or compact rail, a static edge without `giveWay`, a column folded whole by hand and a column that shows no item never give way). Bars with `giveWay` give way by height in give-way order, with no tiers. Room coming back undoes it in reverse.
7. **Floats** are fitted inside the stage, clear of every docked item, bar and kept-clear rect (placement's `fitFloat`); an anchored float sits flush with its side of the content first. "Does not fit" is decided by the hand: a float drop keeps clear of the docked items only while the pointer is still on the item there, else it lies at the hand over them, marked `stays`, and a marked float is only kept inside the stage (and clear of bars and chrome) from then on. What the hand does moves nothing else: an anchored float makes way only for the floats floated or placed by hand before it, and a drop or a hand resize that lands over an anchored float renews `since`, so a float dropped or grown over an anchored one covers it, while one that stays clear of it keeps its `since` and moves nothing. Known: the switch from a column's wall to the hand has no hysteresis, so a pointer jittering on the column's edge can flip the drawn float between the two by a pixel of travel.

`notes` say why the layout looks as it does, coded and machine-readable: stack notes with their edge (`form-down`, `to-menu`, `too-wide`, `no-forms`, `overflow`), `unknown-item`, `twice`, float notes (`float-clamped`, `float-moved`, `float-covers`), give-way notes (`column-shrunk`, `column-folded`, `kept-folded`, `bar-shrunk`, `bar-folded`), content notes (`content-narrow`, `content-short`, `no-column-room`, `content-changed`) and a few more. A note's `code` is the contract.

`previous` (the layout before) makes a change of ages alone reshape nothing, keeps columns folded by give-way folded while the content still fits, and tells the host when the content moved (`content-changed`). `fresh` names edges or items to solve without `previous`.

## Changes

Changes are pure: each takes a dock state and returns a dock state. One that cannot apply (an unknown item or edge, a fixed item, a kind the edge does not take) returns the state it received, the same object, so `after === before` says nothing changed.

- `moveTo(state, id, place)` docks, floats or folds an item. A `Place` is a `DockPlace` (an edge, optionally a zone, and the index among that zone's items, optionally the `space` to keep), a `ColumnPlace` (a new dynamic column at a ring on a side), a `SideBarPlace` (a new dynamic vertical side bar at a ring on `left` or `right`, optionally with `zone` and `space`), a `RailPlace` (a new column holding the item folded by hand, so it shows in the rail) or a `FloatPlace` (a rect, or an anchor). A zone named becomes the item's `align` only where the edge offers a choice between zones.
- `homeFor` and `dockHome` find and restore the place a start state gives an item ("Dock", "Put back", "Reset position").
- `floatAt`, `raiseFloat`, `orientFloat`, `resizeEdge` (an edge's size across), `resizeFloat` (a float's rect through `fitResize`), `liftItem` (the state with an item out of every edge and float; the room it kept, `DockItem.space`, goes to the next placed item in its zone, which stays where it is). `moveTo` docked into a placed neighbor's room consumes it, and `floatAt` lifts first. `orientFloat` turns a float and gives its frame the size the new orient draws it at (a size is kept for each orient, `DockItem.floatSizes`), so a toolbar float turned to a row is framed at its row, never at its old rect.
- `foldItem` / `canFold` (fold by hand to the item's first `folded` form), `markUsed`, `keepItem`, `openItem`, `closeItem`.
- `setSide` moves an edge to the other side of its axis; `setRailMode`; `mergeSideColumns(state, max?)` merges each side's columns past `max` into its `max`-th (by ring), `max` left out being the declared cap (`sideColumns`), or 1 with none. It moves items whole (no `used` or `kept` changes); lowering the cap merges nothing, so a host that lowers it calls the merge.

**The side column cap.** `sideColumns` is the most columns a side may hold, read by one function, `sideColumnCap(state)` (absent or `Infinity`: no cap; `"one"`, deprecated: 1; a whole number of 1 or more: itself; any other number rounded down, never below 1; not a number: 1). A side never gains a column past it: the count is the columns the side would hold if the dragged item were dropped on another side (folded ones and declared ones, empty or not, counted; one the lift empties not, unless declared). A place that makes a column (a new-column line, or a rail stop that makes one) is offered on a side exactly when the side would hold fewer columns than its cap with the dragged item dropped on another side. The line at a lone panel's own ring is its home, not a new column, and is shown as home; next to an empty declared column it may be offered as a line, which draws the panel where it is. Whether a side has room for a new-column place is judged with the item lifted (`columnRoom` takes the dock state with the item out, `c.rest` in `src/targets/virtual.ts`), not on the window at rest: the column the lift empties makes room, so a place is offered that the window at rest would not fit. No change function makes a column past the cap. The layout draws what the state holds, and a host declares no more column edges on a side than its cap. The rules in full: [docking-reference.md](./docking-reference.md), "A cap on a side's columns".

## Targets and refusals

`targets(state, dragged, { previous, endReach, floatSize, floatFromHeld, floatOrient, fresh, grab, pitch })` returns every `DockDrop` for one item: the list of places for menus, keys and the conformance pick (a drag with a pointer is `dockDrag`, below). A target is a placement `Target` (`id`, `priority`, `hit` and `hits`, `slot`, `label`, `free`, `refuse`, `bounds`) plus `item`, the fields a drag intent reads for spring-loaded rails and rooms that open (`arm`, `armedHit`, `opensRoom`, `roomHold`, `roomHit`: they live on `DockDrop`, not on placement's `Target`), `place` (a `DropPlace`), an optional `marker` (the insertion line's rect: data only; a page draws the slot as the landing's one mark) and `after(point, grab)`, which returns a `DropResult`, `{ state, layout, grab? }`: the state a release there commits, its layout, and the grab: where the pointer holds the item in the form the drop lays it in (a float's and a sliding spot's the grab they landed with, every other drop's the `grab` passed to `after`, else the drag's, read in its landing's form, the reading `dockDrag`'s `DockAfter.grab` makes). Only a float's and a sliding spot's landing depends on the pointer. Two options set where a bar's or a toolbar rail's tiles are cut between two overlapping landings, as `lanes()` cuts its spots (`aimCut`): `grab`, where the pointer holds the item (a point, its offset from the item's top left as it is now, px: the press's, or a function of the laid form, "The grab" below; constant for the drag; default the item's middle), puts the cut halfway between the points the pointer would hold in each landing, and `pitch` (default `SPOT_PITCH`, 40 px) keeps it within half a pitch of their overlap. Landings with a gap between them are cut halfway across it whatever the grab; a panel column cuts by halves either way.

One model makes every docked target and refusal: **edge, zones, slots, tiles, then one ordered filter.**

- *Edges.* Every real edge, empty or occupied, plus two virtual edges per side: the column lines and the rail.
- *Zones.* Each edge has start, center and end extents along it: thirds where items keep their length and zones only align them (bars, compact rails), or the span the solver gives each zone where items fill the edge (columns). `DockState.barZones: "nearest"` meets bar zones halfway between landing rects.
- *Slots.* A zone's insertion lines. The item's own place is an interval, home.
- *Tiles.* In a panel column, a zone's extent split halfway between its slots' lines: the pointer aims at the panels, over the leading half of one before it and the trailing half after it (the reference's "Aim order"). On a bar or a toolbar rail the tiles cut by the one rule the lanes cut by, so a toolbar takes the nearest landing in `targets()` as it does in `lanes()`: the places are cut by their landings, across zones (the three layouts, below; [decision 0010](decisions/0010-three-layouts.md)).
- *Filter.* (i) the edge and zone take the kind; (ii) the drop fits: no » entry, no new overflow, every fixed item keeps its form (a `stepping` one may step), place and least length (a growing title's least is its natural width: its growth is spare room, so a drop beside it lands as beside a title of that width that doesn't grow), and the slot covers no kept-clear rect. A movable grower on a bar counts at its natural length too: every drop-room reading of a bar (its zone extents, slot lines, cards, the dragged item's own place and an empty zone's probe) is taken in one layout, the window solved with every movable grower's growth off (solved once per drag), so what its growth pushes along counts where it would lie without it and the places beside it are those of the same state with the growth off; dragged, the grower's drop layouts are the drop's state solved with its growth off, it and its bar's neighbors at its natural length, and solving the state grows it; (iii) space ownership and clipping, so that every point belongs to one place (owned beats virtual beats overreach); (iv) `blocked` rects become `none` targets. A slot that (i) or (ii) removes becomes a **refusal** over its own tile.

| Id | Names | Priority |
| --- | --- | --- |
| `gap:<edge>:<zone>:<at>` | a slot before the `at`-th item of an edge's zone | 2 |
| `strip:<edge>:<zone>` | a zone's one slot on an edge with no members | 2 |
| `column:<side>:<ring>` | a new column on a side's column line | 2 |
| `sideBar:<side>:<ring>` | a new dynamic vertical side bar on a side's panel boundary | 2 |
| `rail:<side>:<ring>` | docking folded into a side's rail (a dwell-armed strip under a `railDrop` policy) | 1 |
| `side:<side>` | an anchor edge moved to the other side of its axis | 2 |
| `home:<item>` | the item's own place: a release changes nothing | 1 |
| `none:<i>` | the `i`-th `blocked` rect | 1 |
| `float:<item>` | floating anywhere in the plane | 3, free |
| `refuse:<edge>:<zone>[:<n>]` | a refusal | ranks 2.5 |

`targetId`, `parseTargetId`, `placeTargetId` and `virtualEdgeId` build and read these ids. `refusals(state, dragged)` returns each `DockRefusal`: its `edge`, `zone`, `hit` (and `hits` when targets cut it into pieces), `bounds` (the stage) and `reason`: `not-accepted` (the edge or zone does not take the kind), `no-room` (the drop would not fit along the edge: lack of length), `too-thick` (no form of the item fits across the edge: the bar is thinner than the item), `own-place` (the stretch beside an item alone in its zone). A release over a refusal commits nothing; the item goes home. `refusalTargets` turns refusals into targets for a drag intent (`refuse: true`, ranked after priority 1 and 2 and before 3 by `pickRank`). `stops(state, dragged)` orders the places (no home, no none) for "Move to" menus and arrow keys: stops are the places, the pointer takes the nearest, so a place no pointer reaches (its landing never the nearest) is a stop but no target. Items an edge lends through `showIn` are dragged as items of the edge they show in; hidden edges have no targets.

Targets are generated with `previous` so every `after` is solved as the drop will be; a dropped item counts as just used.

**Three layouts, one job each.** On a bar or a toolbar rail, where a movable grower makes the drawn window differ from the room a drop counts in, each question reads one layout:

1. *Which places exist and fit*: the room, growth off (`withoutBarGrowth`, solved once per drag). The gap beside a grown row stays a place.
2. *Where the aim cut between two places lies*: halfway between their landings (`aimCut`), each landing in the layout its own drop commits, so a grower is as that commit draws it. `targets()`' tiles and `lanes()`' spots both read this; no cut is read from insertion lines, as drawn or with the growth off. A place over free room is a sliding spot: its range is the room its drop makes (flush after the neighbor before it, a grower at its natural length, to flush before the one after it), its landing at the hand, so its facing landings are its range's ends.
3. *What is drawn*: `shown(frame)` (One layout, below).

"No target where no pointer reaches" holds, with "reaches" judged on these landing cuts: a place has a target when its stretch between the cuts either side is non-empty. A grower's spare room is reachable, as a landing lies in it: dropped after the grower, a toolbar lands at the bar's end and the grower gives way. A place is unreachable only where its landing is a neighbor's, or where its cut after it would lie before its cut before it (it lies between two overlapping landings): it is left out of the cutting, so it moves no other cut, and it is a stop all the same. Several slots of one place (one order of the bar's items, docked in different zones) share its stretch by the room's zone extents: which zone a drop over free room docks in is not yet one rule.

## Lanes

`lanes(state, dragged, options)` arranges the same targets for a **landing model** (`@n-uf/motion/drag`'s `createLandingModel`), where the pointer picks a place by where the item would land rather than by a hit area. It returns `DockRegions`:

- `lanes`: every edge that takes the item, plus virtual lanes (a new column's line, a declared rail), each with its `rect`, `hits`, `axis` (`"x"` or `"y"`), `spots`, `refused` stretches and `marks` (as seen, the held item drawn nowhere). A held frame's are `dockDrag`'s (below). `rect` is where the lane is drawn: its marks lie inside it. `hits` is where the lane is hit, over the layout as seen: one or more rects inside `rect` that do not overlap; their order means nothing. For most lanes `hits` is `[rect]`. A new column's lane beside a seen column is hit only where `targets()` offers its line, so that it never takes that column's place, and a column's lane is not hit inside that line's zone. A side's one line, with no column seen beside it (`column:<side>:$`), is hit over its drawn box, less the rail and less the band of a column there that draws nothing and takes the held item: on a side that shows no column there is nothing else to mean. Where a side shows no column but holds one that draws nothing, a drop on its band goes into that column. On a side whose only column draws nothing, a release on that column's band, more than 12 px inside the band's inner side (the reach of a held lane, `exit`, at the default margins), opens no new column when the pointer came from beyond that inner side, rested 320 ms, moved there at 2, 8 or 120 px a frame and rested 480 ms. As tested (`test/closed-band.test.ts`, over its dock state, host-shaped and empty-side windows, at three heights): from 12.5 px in, every 48 px across, a release joins at each of those paces; at 2, 6, 8.5 and 10.5 px in, at 8 or 120 px a frame, no release there opens a new column, and a release there may not join yet (a pending check). Within 8 px of the band's outer side (where that side is not the window's edge) a release may float, as at the depth margin of any lane. Where the band covers the line's whole box, the line keeps its box, and the column's lane wins the tie.
- a `DockSpot` is one place a drop lands: a stable `id`, its `along` stretch of the lane (the part of the lane that picks it), its `landing` rect, its `target` (the drop and its `after()`), `home` for the item's own place, `pitched` for a spot over a free stretch, `slide` for a sliding spot (`LaneSlide`: `from`, `to`, `snaps`, `snapDistance`, `step`, the grain of a start that snaps to nothing: whole pixels), and `others`, a key for where its drop draws every other item. A change between two spots with the same key moves only the held item; between different keys it reflows the window, so a model gates only those.
- A lane's `refused` stretches (`LaneRefusal`: `along` and `reason`) take no drop of the item and are at least the item's length (a shorter one joins its spots). `DockRegions.refused` holds the refused places outside every lane ("Can't go here"), and `DockRegions.refusals` the drag's refusals from the same generation as the spots (what `refusals()` gives).
- `content`, `blocked` (what the open space excludes: drawn edges, docked items, kept-clear rects, a drawn declared rail, `DockState.blocked`), `stage`, `floatRegion` (the stage less the inset at its sides, where a float may lie), `item` (the held item's size) and `float` (the float target).

How stretches are cut. In a panel column, between two spots that share a neighbor, the boundary is that neighbor's middle as drawn, so a column takes a panel by halves. On a bar or a toolbar rail, and between any two other spots, it is halfway across the gap between their landings, each in its own layout, so the pointer is at the landing it picks. Where two landings overlap (spots a pitch apart), the cut is made at the grab: halfway between the points the pointer would hold in each, `options.grab` read in each landing's own form ("The grab", below), so a pointer back at its press point picks the item's own place however far from its middle it was pressed. Cuts are kept inside the lane and in order.

Spots on free stretches. `options.stretchPositions` is `"free"` by default: each free stretch of a bar or a toolbar rail is one sliding spot (id `…@slide`). A stretch is the room the drop makes: from flush after the neighbor before it to flush before the one after it in the forms a drop there leaves them in (a neighbor that steps down to a shorter form to make room counts; a push of a neighbor is no room made). With `"pitched"` they get spots at a fixed pitch instead (`SPOT_PITCH`, `options.pitch`; 0 or less turns pitched spots off, and under `"free"` it only sets the sampling step, 40 px when it is 0 or less), each a dock keeping `space`. Pitched, the item's own place is one landing for half a pitch around it: no other spot lands that near. A sliding spot's drop, `target.after(point, grab)`, lands the item's start at the pointer less the grab, clamped between flush against either neighbor and snapped within `options.snapDistance` (8 px) to the stretch's ends, the item's own place and any dock inside (a center dock's snap moves its center neighbor, by design); a release within the snap distance of the item's own place is home. A step comes only where the order changes (passing a neighbor). A spot's `target.place` is the dock at its listed landing; a sliding spot commits through `after(point, grab)`, and the landing model's release says where: its `point`, with `home` true where it lands at the item's own place. A stretch bounded on both sides by zones the held item cannot dock in gets no sliding spot; on an over-subscribed edge the solver gives fractional positions, so a frame and its commit can differ by about a pixel. See the reference's "Stretch positions".

Marks. Each lane's place guides lie in one layout: `lanes()` gives them as seen, a drag's `after(held)` in that held place's layout (its room open), one at every place a drop lands but the held one's. A neighbor's giving way is judged in that same layout. So a pending or approached lane's guide before entry is its mark after it: the held item left out at the landing it takes (or would take) there, never at its floating rect. They say only "you can drop here":

- Room the item fits in is a `box`. Beside the held item, room from a pitch is a box too (`:before` or `:after` in its id).
- A room's `box` on a bar or a toolbar rail has a fixed striped end inside it (`hatch`, `HATCH_END`, the neighbor's id in its `givesWay`) at each side whose neighbor gives way when the item lands there: it moves away, leaves the lane (the menu, a float) or steps down to a shorter form than it has now. That holds whether or not the room as seen is shorter than the item; where no neighbor gives way the box is plain. Room that partly fits (from a pitch, shorter than the item) is such a box. Nothing is drawn on the neighbor.
- Room under a pitch, or none (two items that touch, a lane's end flush), is a `line`. A panel column keeps its lines: a joint between two panels, and its head and tail, are zero-thick lines (a host draws them through `guideRects`, whose `lineThickness` makes them 2 px), its room a `box`, and it has no striped ends: panels give way by halves, never by stepping down. The panel-drag rules are below.
- An empty lane (`options.emptyLanes`) is a `box` at its real size, the band it would open (`"real"`, the default), or a thin striped strip on its window side (`hatch`, `HATCH_EDGE`, `"edge"`). Either way it is cut around every item docked in a bar or a toolbar rail.
- No mark lies over an item its lane draws: the marks read every item's drawn rect (`DockItemLayout.rect`), a grown one at its grown length, never at the length it would keep (`reservedRect`). So a growing title that fills its bar leaves no free room beside it: the guide there is a line at the title's drawn end, though the drop still takes the title's growth ([decision 0005](decisions/0005-growth-is-spare-room.md), [decision 0010](decisions/0010-three-layouts.md)). Where the drawn room beside the title takes a box and the title gives way to the drop, the box has its striped end at the title (`givesWay`). A movable grower is read the same way: before entry the guide beside it is cut in the shown layout (`shown(frame)`, the window at rest), where the grower covers its own slack, so that place shows a line at most; in a held place's layout (its release's commit) it has taken that stretch, so no mark lies over it either. Its growth is spare room for the drops (the places are counted with it at its natural length, and a landing lies in it), and the frame that lands an item beside it draws it given way, as the commit does. A held movable grower's landing is its natural length, and so is a float of it, which keeps the hand's share of the grown rect it was pressed on. As seen the lifted item is drawn nowhere, so its own place is free room; in a spot's layout it is drawn where it lands, and beside it on a sliding spot (where it lands anywhere) any room from 8 px is a box.

**Place guides for a panel drag.** A panel column's marks follow the rules above and the landing model's guide rules (which lane shows, and the held place it stands for: docs/motion.md, The landing model), with these particulars; they all come from `lanes()`' marks and `guideRects`, and a host adds none:

- A **line** is a panel's place between two panels in a column, a joint (also a column's head and tail). Docking gives it zero thickness, as the panels touch; it is drawn 2 px, centered on the joint.
- A **box** is the room a panel would take: its own place, or an empty column or a new column, at real size, after the room opens.
- An empty or new column's guide is the column's box in its after-entry layout (the one-layout rule: the mark before entry is the mark after it), consistent with Snap making room for a panel that moves to a new column. Where the held panel is drawn over a new column's landing, the mark is a line on the landing's far side instead.
- An emptied side column the dock state still declares as an edge is a lane of its own (its id the edge's, its one spot's target `strip:<edge>:start`, the edge's single slot, not a rail strip). Its guide is its box at real size, as a new column's is, and while the panel is held in it nothing is drawn over the panel. With `sideColumns: "one"` a side with a declared column edge, empty or not (a lone panel's lift empties it, or it was empty already), has it as its column, so it is the side's only lane and no `column:<side>:$` lane is offered for the same place and no two lanes draw one box.
- **No striped end** for panels: panels give way by halves, not by stepping down to a shorter form, so no partly-fits cue is drawn. (`emptyLanes: "edge"` draws an empty column as a thin striped strip on its window side, as for a toolbar rail.)
- **Under `"near"` and `"all"`** the rules are the toolbars': `"near"` shows the held, pending or approached lane's, `"all"` every lane's.
- **Under `"all"` every place of the frame gets one guide, and home is one place.** Home's guide is its emptied column's box where the lift emptied the column, else the held panel's own slot, shown as home, drawn whichever lane the pointer is over (the landing it would take there is the slot itself, so that landing never cuts it; another lane's marks, where they meet it, still may). The lines on either side of the held panel's own slot are not places and are drawn on neither side. A line along a lane (a column's own line) takes no room from a box in it. The place the pointer holds is drawn as its landing and has no guide, where the window is drawn at rest (Outline) as where the room is open: the landing lies in the held place's layout, so that guide is dropped by its place, not by the landing's rect. As tested (`test/guides-home-once.test.ts`, with and without the frame's room, over the host-shaped windows, the document windows and the toolbar windows of the guide-continuity corpus): for panel drags, that every guide is a place of the drag and that home is drawn exactly once whenever the pointer does not hold it; for panel and toolbar drags, that no place has two guides, that the place the pointer holds is drawn as its landing only, and that only its marks leave: the held lane's guides are its marks less exactly the held place's, and no other lane loses a place. Where a lane's one place is the held one (an empty bar, whose whole free stretch is one sliding spot), that lane draws no guide in Outline: near guides over an empty bar are none there, while with the room open they are the room on either side of the landing (`:before`, `:after`, places of their own name; `test/guides-empty-bar.test.ts`). Nothing is claimed here of a refused stretch under `"all"`: no window of the corpus has one.
- **A line or strip a rect meets only at its end is shortened, not dropped.** A toolbar over the last 10 px of a column's line (or its first 10 px) costs the line those 10 px and the clearance; only a rect across its middle thins it across its thickness, as before, and a part under `minLength` is left out.
- **Ownership.** The line widening is the library's (`guideRects`' `lineThickness`, default 2 px): a host passes the lines as given and does not widen them.

No mark lies over an item, the held item or a float, or in a refused stretch. No two edge lanes' marks overlap: at a corner a lane not drawn gives way to a drawn one, and between two not drawn the bar owns it. The lanes' hit rects follow the same rule for a drawn edge that takes the held item: an empty bar's lane stops at the side of a drawn rail across its end, so a pointer on the rail is in the rail's lane; beside a drawn edge that refuses the item (a panel column, for a toolbar) the corner stays the bar's. The clip loses no landing, and the corner clip makes no zero-length stretch. A virtual lane is drawn over what it would push.

Marks have ids that stay while the items either side stay, so a host keys its drawing by them.

A declared rail is one lane with one spot, its end (`rail:<side>/end`), for an item that is not a tile of it. A column folded into it is a lane of its own for its tiles, drawn where its run of tiles lies (the hull of its rail segments), not over the whole rail: its hit rect, its spots' stretches and its marks lie in the run, its spots are the column's gaps (as for a column drawn as a rail), and the rest of the rail is the rail's: home for a tile of that column, as `targets()` says there. The lanes and `targets()` decide the same at every point of a rail (`test/one-layout-rail.test.ts`, `test/one-layout-rail-b.test.ts`), with no exceptions. A drawn rail owns its whole rect, less the held tile's own run, so a new-column line's zone starts where the rail ends (`targets()` offers no line over the rest of a rail, past the last tile or below a held tile's run). A new column's lane beside a seen column is hit only where `targets()` offers its line, so that it never takes that column's place: its hit rect is its line's zone, less the rail as seen. A side's one line, with no column seen beside it, is hit over its drawn box, less the rail and less the band of a column there that draws nothing and takes the held item: on a side that shows no column there is nothing else to mean. The place its box lands on (where a lifted tile's rail was, or where a column that folds for it is drawn) is where its marks are drawn. A new-column line beside a seen column owns its zone, as a drawn rail owns its rect: where the zone reaches into a column drawn as seen, the column's lane is not hit there. A side's one line cuts nothing: the lane of a column there that draws nothing keeps its rect, as in 26.12.13, and the line is not hit over that band. Where a side shows no column but holds one that draws nothing, a drop on its band goes into that column. On a side whose only column draws nothing, a release on that column's band, more than 12 px inside the band's inner side (the reach of a held lane, `exit`, at the default margins), opens no new column when the pointer came from beyond that inner side, rested 320 ms, moved there at 2, 8 or 120 px a frame and rested 480 ms.

## One layout: a drag's held places (`dockDrag`)

`dockDrag(state, dragged, options)` is a drag of one item (the options are `lanes()`'s: `previous` is the committed layout at the lift, the one every solve and the commit read; `grab` where the pointer holds the item, a point or a function of the laid form: "The grab", below). It gives:

- `regions`: `lanes()`'s, for hit-testing only (hit rects as seen, stable for the drag).
- `home`: the item's own place at the lift, `{ lane, spot }`: the spot `lanes()` marks `home` (a docked item's). Absent for a float. It is what a landing model's `home` option takes, so `createLandingModel({ ...drag, preview })` is the whole wiring; a host that wants another home passes its own after the spread.
- `after(held)`: THE layout of a held place. A held place (`DockHeld`) is a spot with the pointer, `{ kind: "spot", spot, point }` (a sliding spot lands where the hand holds it), the float at the pointer, `{ kind: "float", point }`, or null, rest (the window as seen, the held item drawn nowhere). `after` gives the dock `state` a release commits, its `layout` (that dock state solved with the drag's `previous`, as the commit solves it, except a movable grower on a bar: its held layout draws it, and its bar's neighbors, at natural length; solving the state grows it), the `landing` (the held item there), the `grab` (where the pointer holds the item in the form it shows there; never absent), every lane's `marks` in that one layout (`DockLaneMark`: a mark with its `lane`), and for a spot its lane's `spots` with their stretches cut in that layout (a panel column by halves of what it draws). Remembered per held place: a fixed spot is solved once, at the lift.
- `landingOf(held)` and `spotsOf(spot)`: what a landing model reads (`@n-uf/motion/drag`'s `LandingGeometry`; the drag fits it as it is, `createLandingModel({ ...drag, preview })`, `preview` being the `DragPreview` the host also gives `previewPlan`: the guide level has that one home).
- `shown(frame)`: the layout the frame draws, by the draw rule ("What a held frame draws"). `DockGuideFrame` carries the model's `room` (`LandingFrame.room`) for it.
- `guides(frame)`: a landing frame's guides, each lane's marks from the held place it names (rule B): a lane drawn on screen (in `shown(frame)`) is drawn there, less the landing the pointer would take in it; a lane the screen doesn't draw (an empty edge, no band) takes the layout that creates it: for the Near lane its would-land held place's, for any other its one spot's, its room whole, giving up where it meets a lane drawn on screen (between two such, the bar keeps the corner); `emptyLanes: "edge"` creates nothing. The Near lane's marks win where they meet another lane's.

A host draws every item but the held one in the layout the draw rule below names (`shown(frame)`), the held item at the pointer or gliding to `frame.landing`, the guides from `guides(frame)` through `guideRects` for cosmetics only, and stores `after(release).state`. It never passes an item's rect (a docked item, a float, the landing) as a clear rect: the marks already leave them out. It may keep a cosmetic clearance around its own held chrome, the held copy's outline as drawn (the lab keeps its guides 2 px clear of it in the held lane), which only trims a guide by a few pixels. Under "near" a rail beside refused columns shows its guide first at entry (pending or held), already at its after-entry box.

**The grab** ([decision 0013](decisions/0013-grab-as-a-function-of-the-form.md)). `options.grab` says where the pointer holds the item. It is a point (px from the item's top-left corner as it lies at the lift: the press's) or a function `(form, size) => Point | undefined` (`DockGrab`): `form` is the laid item's layout entry (`DockItemLayout`: axis, form, form kind, rect) with the place it lies in (`DockGrabForm.place`: `{ kind: "float" }`, `{ kind: "spot", edge }`, or `{ kind: "rail", side, orient }` for a side's rail), `size` the laid size (on a sliding spot the item's own length on that edge by its landing's cross, not the stretch's length: a far-end grip of a movable grower is read at its natural length, its grown part past it), and the point it gives is in that rect's own coordinates (kept inside it). A host's grip lies at a different spot of each form (a row's grip strip at its left end, an icons column's at its top), so only the host can say where the pressed spot of the grip lies once the form changes:

```ts
const press = { sx: 0.5, sy: 0.5 }; // the press's share of the grip, taken at the lift
const grab = (f: DockGrabForm, s: Size): Point => {
  const g = f.axis === "row" ? { x: 0, y: 0, width: 12, height: s.height } : { x: 0, y: 0, width: s.width, height: 12 };
  return { x: g.x + press.sx * g.width, y: g.y + press.sy * g.height };
};
const drag = dockDrag(state, "toolbar", { previous, grab }); // one closure for the whole drag
```

- **One path.** A plain point becomes the library's own twin function at the lift, and everything reads one function: at the item's own form and size the press itself; in a float the press in px (a movable grower pressed on its grown rect keeps its share of it); on a spot or a rail, along the item's own length the press's share, across it the middle. A function that gives `undefined` for a form (one the host has never measured) leaves it to the twin. A plain point lands exactly as before.
- **The lift.** At the item's own form and size the function gives the press point. `after(null).grab` is that point; a host seeds its held item with it (`holdItem(item, drag.after(null).grab)`). A function that, asked again at the item's own form and size, gives a point more than 0.5 px from the press it gave at the lift is noted once to `options.onGrabNote` (`DockGrabNote`, code `lift-drift`): its held item would jump at the lift. The library reaches no console; a host passes the callback in development and says it (the lab warns).
- **Pure for the drag.** The same form and size give the same point for the whole drag; the function reads neither the pointer, the time nor the page. The library keeps no memo of its answers; the lift's work is remembered per options, a function by its identity, so a host keeps one closure per drag (in a ref at the lift), never one per render.
- **A float** lands at the pointer less the grab in the float's form, then fitted as before (keep-clear, the stage, the rail strips). A **sliding spot** lands at the pointer less the grab along the lane, the grab in the form the item takes in its stretch; the part across the lane moves nothing in the landing. Either, where the landing lies in another form than the one the grab was read in, is aimed once more with the grab in that form, never again: it switches form only where the new form holds under its own grab, and at a fold threshold (each form's grab landing it in the other) the form it had stays. The grab given back is always the shown form's. A **fixed spot** doesn't move to honor the grab (its slot is the dock order's); the cut between two overlapping landings lies halfway between the points the pointer would hold in each, the grab read in each landing's own form, and a release into a fixed slot glides.
- **The held copy** is drawn at the pointer less `after(held).grab`, at the size of the form it shows, home and refused places included. A host whose held copy changes form calls `held.resize(size, after.grab)` (`@n-uf/motion/layout`): the held point moves with the size on the item's one settle. Shown equals landed when nothing is clamped (a keep-clear push excepted) and on settled frames; with the pointer still, a frame and the next draw the same.

**What a held frame draws.** The rule, stated once here (motion.md, decision 0003 and the reference point to it): a held frame draws `after(held).layout` while its room is open (`frame.room`); a float frame whose room is not open, and the Outline mode (it never makes room), draw the window at rest (`after(null).layout`), and the gap closes on release. The float exception is this rule's float half, and it is decided (2026-11-21, [decision 0003](decisions/0003-one-layout-per-state.md)): `after(float)` is what the drop commits, so docked items close the gap when the item is let go, not during the drag (the one-preview rule: the dragged item is the only thing that moves). The float's landing still equals the commit. It is the one exception of the DOM sweep (the lab's `one-layout-items-landing` checks only the landing on float frames).

`shown(frame)` reads that rule and `guides(frame)` is cut in it. A host passes the landing model's `room` in the frame it hands them, and false where it draws no room for a spot.

Ids. A spot id is `<lane>/<zone>/<item before or ^>|<item after or $>`, an empty edge's `<lane>/<zone>`, a pitched spot's `…@<pitches from its neighbor>` (`@0` keeping no space; a stretch's end keeping some space `…@to:<neighbor>`), a spot over a neighbor itself `…@in:<neighbor>`, a sliding spot's `…@slide`, a virtual lane's `<lane>/line` or `<lane>/end`. A new column's lane id is `column:<side>:<column>` for the line outside that column, `column:<side>:<column>:inner` for the line inside it, and `column:<side>:$` for a side's one line with no column seen beside it; its spot id is the lane id and `/line`.

`owns` marks a lane whose rect is its own: a rail drop strip at the window's side (`DockState.railDrop`), which every other target of the drag gives up, so a landing model gives it the pointer inside it over any lane it overlaps.

`lanes()` is remembered per state and options (`previous` by identity); a drag's held places (`dockDrag`) reuse that work.

## Host wiring

The library draws nothing and listens to nothing: a host holds a `DockState`, draws the rects `solve` gives, and feeds pointer events to `dockDrag` and the landing model. This section is that loop in plain TypeScript, how a Vue or Svelte host draws it, what touch needs, and how to keep iframes mounted.

### Plain TypeScript recipe

A two-column window with two panels. Each panel is one element in one flat container, markup like `<div id="window"><section data-panel="files"><header data-grip>Files</header>…</section>…</div>`.

```ts
import { solve, type DockItem, type DockLayout, type DockState } from "@n-uf/docking";
import { dockDrag } from "@n-uf/docking/drag";
import { createGripPress, createLandingModel, LANDING_MARGINS, LANDING_TOUCH_MARGINS, type LandingModel } from "@n-uf/motion/drag";

const form = (kind: "open" | "header", main: number) => ({ kind, main: { min: main, natural: main }, cross: { natural: 200, min: 120 } });
const panel = (id: string): DockItem => ({ id, kind: "panel", used: 0, forms: { column: [form("open", 240), form("header", 28)] } });
const edge = (id: "left" | "right", items: string[]) => ({ id, side: id, ring: 0, accepts: ["panel"], items, cross: { min: 120, max: 320 } });

let state: DockState = {
  stage: { x: 0, y: 0, width: 640, height: 360 },
  edges: [edge("left", ["files"]), edge("right", ["inspector"])],
  items: { files: panel("files"), inspector: panel("inspector") },
  floats: [],
  floatKinds: ["panel"],
};
let layout: DockLayout = solve(state);

// One flat container; every panel's element stays in it for good.
const root = document.querySelector<HTMLElement>("#window")!;
Object.assign(root.style, { position: "relative", width: "640px", height: "360px" });
const panels = new Map<string, HTMLElement>();
for (const id of Object.keys(state.items)) {
  const el = root.querySelector<HTMLElement>(`[data-panel="${id}"]`)!; // contains a [data-grip] and any iframe
  el.style.position = "absolute";
  panels.set(id, el);
}

function draw(shown: DockLayout, held?: { id: string; x: number; y: number; width: number; height: number }): void {
  const floatZ = new Map(shown.floats.map((id, i) => [id, String(i + 1)]));
  const heldZ = String(shown.floats.length + 2);
  for (const [id, el] of panels) {
    const item = shown.items[id];
    el.style.display = !item || item.rail || item.tab || item.inMenu ? "none" : "";
    if (id === held?.id) {
      Object.assign(el.style, { display: "", left: `${held.x}px`, top: `${held.y}px`, width: `${held.width}px`, height: `${held.height}px`, zIndex: heldZ });
    } else if (item) {
      Object.assign(el.style, { left: `${item.rect.x}px`, top: `${item.rect.y}px`, width: `${item.rect.width}px`, height: `${item.rect.height}px`, zIndex: floatZ.get(id) ?? "" });
    }
  }
}
draw(layout);

const press = createGripPress();
let active: { pointerId: number; id: string; touch: boolean; grab: { x: number; y: number } } | null = null;
let drag: ReturnType<typeof dockDrag> | null = null;
let model: LandingModel | null = null;
const at = (e: PointerEvent) => {
  const b = root.getBoundingClientRect();
  return { x: e.clientX - b.left - root.clientLeft, y: e.clientY - b.top - root.clientTop };
};
function end(): void {
  active = drag = model = null;
  press.cancel();
  draw(layout);
}

root.addEventListener("pointerdown", (e) => {
  const grip = (e.target as Element).closest("[data-grip]");
  const id = grip?.closest<HTMLElement>("[data-panel]")?.dataset.panel;
  const item = id ? layout.items[id] : undefined;
  if (e.button !== 0 || active || !grip || !id || !item) return;
  const p = at(e);
  active = { pointerId: e.pointerId, id, touch: e.pointerType === "touch", grab: { x: p.x - item.rect.x, y: p.y - item.rect.y } };
  grip.setPointerCapture(e.pointerId);
  press.down(p, e.timeStamp, { touch: active.touch });
});

root.addEventListener("pointermove", (e) => {
  if (!active || e.pointerId !== active.pointerId) return;
  const p = at(e);
  if (!model) {
    const lift = press.move(p, e.timeStamp);
    if (lift === "refuse") return end();
    if (lift !== "lift") return;
    drag = dockDrag(state, active.id, { previous: layout, grab: active.grab });
    model = createLandingModel({ ...drag, preview: "glide", margins: active.touch ? LANDING_TOUCH_MARGINS : LANDING_MARGINS });
  }
  const frame = model.update(p, e.timeStamp);
  const after = drag!.after(frame.held);
  const size = after.landing ?? layout.items[active.id]!.rect;
  draw(drag!.shown(frame), { id: active.id, x: p.x - after.grab.x, y: p.y - after.grab.y, width: size.width, height: size.height });
});

root.addEventListener("pointerup", (e) => {
  if (!active || e.pointerId !== active.pointerId) return;
  if (model && drag) {
    const done = drag.after(model.release(at(e), e.timeStamp));
    state = done.state;
    layout = done.layout;
  }
  end();
});
root.addEventListener("pointercancel", (e) => active && e.pointerId === active.pointerId && end());
addEventListener("keydown", (e) => e.key === "Escape" && active && end());
```

A panel folded to a rail, a rail tab, or the » menu (`item.rail`, `item.tab`, `item.inMenu`) is hidden with `display: none`, never removed. A press that never lifts is a click (`press.up` says which, and a double); this loop ignores it. The held panel is drawn at the pointer, and every other panel in the layout `shown(frame)` returns (the draw rule in "What a held frame draws"). A full host also calls `model.update(p, now)` on animation frames during a drag so a still pointer satisfies the landing model's `rest` gate. `pointercancel` and Escape drop the drag and redraw the committed layout. For larger plain-TypeScript hosts in this repository, see `apps/web/src/demos/desk.ts` (`solve`-based layouts), `apps/web/src/demos/chrome-dock.ts` with `apps/web/src/islands/dock-chrome.ts` (`solve`, `targets`/`refusals`, and `createDragIntent`), and `apps/lab/src/docwin/` (the full `solve` + `dockDrag` + `createLandingModel` loop).

### Drawing in Vue or Svelte

A reactive framework needs no adapter. Hold the `DockState` in state, derive `solve(state)`, position each keyed `.panel` with `position: absolute` inside one `position: relative` container from `layout.items[id]`, and forward the pointer events to `dockDrag` and `createLandingModel` as above; a commit assigns `done.state`. Key each panel by its `id` over a fixed key order such as `Object.keys(state.items)` (not `layout.items`, whose order changes across moves) so its element (and any iframe in it) is never recreated or reordered in the DOM.

```vue
<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { solve, type DockState } from "@n-uf/docking";
const state = shallowRef<DockState>(initial); // the host's starting state
const layout = computed(() => solve(state.value));
const ids = computed(() => Object.keys(state.value.items));
const box = (id: string) => {
  const r = layout.value.items[id]?.rect;
  const z = layout.value.floats.indexOf(id);
  return r && { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: z >= 0 ? z + 1 : undefined };
};
const shown = (id: string) => { const i = layout.value.items[id]; return !!i && !i.rail && !i.tab && !i.inMenu; };
</script>
<template>
  <!-- inside a position: relative container; .panel is position: absolute -->
  <section v-for="id in ids" :key="id" v-show="shown(id)" class="panel" :style="box(id)" />
</template>
```

```svelte
<!-- inside a position: relative container; .panel is position: absolute -->
{#each ids as id (id)}
  <section class="panel" style={css(id)}></section>
{/each}
```

In Svelte, `ids` and `layout` are `$derived` values, and `css(id)` guards on `const item = layout.items[id]`: returning `display: none` when `item` is absent (a closed item or hidden edge), folded to a rail or a rail tab (`item.rail`, `item.tab`), or in the » menu (`item.inMenu`), and otherwise setting the `.panel` (`position: absolute`) `left`, `top`, `width` and `height` from `item.rect`, plus `z-index` from `layout.floats.indexOf(id) + 1` when floating.

### Touch drag

How a finger drags, as built. `@n-uf/docking` is pointer-type agnostic: it takes `Point` and `Rect` only. The touch rules live in `@n-uf/motion`:

- **`@n-uf/motion/drag`**: `createGripPress` (through `liftDecision`) takes `{ touch: true }`. With `DRAG_DEFAULTS`, a touch lifts after `touchHold: 180` ms and then `touchLift: 8` px; moving 8 px or more before the 180 ms are over returns `"refuse"`, ending drag recognition so the host does not lift on early travel. `liftDecision` is driven by moves and has no timer of its own: after the hold, the first move 8 px or more from the press lifts. `LANDING_TOUCH_MARGINS` (`exit: 16` px, `spot: 8` px, against the mouse's 12 and 6; `edge: 48`, `lift: 16` and `laneShare: 1/3` as for a mouse) is the margin set for `createLandingModel`.
- **`@n-uf/motion/gestures`**: `createTouchPress` suits a draggable item inside a scrolling surface, where holding still should lift with no travel. With `TOUCH_PRESS_DEFAULTS` the press lifts after a `hold` of 220 ms on a `TimerSource`; travel along the scroll axis of `scrollEscape: 10` px transitions to `"scrolled"` (never lifting), and `lift: 6` px across it lifts at once. `createRecognizer` (`RECOGNIZER_DEFAULTS`) has a touch drag threshold of 8 px, an optional long press (500 ms), and a second finger cancels the press and starts a pinch.
- **What the host does**: Wire DOM `pointerdown`, `pointermove`, `pointerup` and `pointercancel`; follow one `pointerId`; on `pointercancel` drop the drag and commit nothing; set CSS `touch-action: none` on a dedicated grip (which disables browser scrolling on that grip so the host receives all touch moves), or omit it inside a scrolling container and pair with `createTouchPress` or `liftDecision` refusal so early movement stays with the browser's scroll gesture.

The touch rules in `@n-uf/motion` (`liftDecision`, `createTouchPress`, `createRecognizer`, and `LANDING_TOUCH_MARGINS`) are covered by unit tests; the repository also records one synthetic touch drag check in headless Chrome in its comparison lab. They have not yet been tested end to end on physical iOS or Android devices in this repo.

### Keeping iframes mounted

`@n-uf/docking` and `@n-uf/placement` never touch the DOM (`scripts/check-dist.mjs` checks this on the built packages), so the library never reparents, hides or remounts a host's element. A host that keeps each panel's element, and any `<iframe>` in it, under one flat, stable container in a fixed DOM order keyed by the panel's `id`, and only updates its geometry (`left`, `top`, `width`, `height` or `transform`), `z-index`, or `display`, keeps the iframe's state across dock moves, column switches, floating and resizes. The recipe above does that. Two cautions fall to the host:

1. **Do not reparent, reorder, or unmount a panel.** Moving its element between column, bar and float containers, reordering it within the same parent (for example via `appendChild` or iterating `Object.keys(layout.items)`), or removing it when it folds to a rail, a rail tab, or the » menu reloads its iframes. Keep a fixed DOM order (such as `Object.keys(state.items)`), hide folded panels with CSS, and order floats and the held panel with `z-index`.
2. **A cross-origin iframe can swallow pointer events.** While a drag crosses it, `pointermove` and `pointerup` may never reach the host. Capture the pointer on the grip (`setPointerCapture`, as above), or set `pointer-events: none` on the iframes for the length of the drag.

## Storage

`storeDockState(state)` returns plain JSON-safe data carrying a format version (`v`): the edges (id, side, ring, items, `size`, `column`), the floats (rect, `orient`, `anchor`, `since`), the items' state, and `railModes`. Nothing about kinds, forms or limits is stored: those are the host's.

`readDockState(data, base)` reads it back over `base` (the host's state as it starts: its items' definitions, edges, kinds and stage) and never throws. Anything but an object of the supported version gives `base` back with the reason in `error`. Inside one, whatever cannot be used is dropped and listed in `dropped` (an unknown edge, an unknown or repeated item, an item an edge does not accept, a float of a kind that does not float, a bad field, an unknown field). An edge is matched by its id: its side, ring and limits come from `base`, its order and `size` from the store; a dynamic column the base lacks is made from the side's template. A float's rect is clamped into the stage on read. A stored state that places an item nowhere leaves it where `base` has it.

A store of version 1 from before a field took its present shape is migrated as it is read, and `migrated` lists what was rewritten (`item:<id>:floatSize`: an item's one old float size, now its `floatSizes` for the orient its float is in); it is empty for a store of today's shape. Writing is always today's shape, so a host that finds `migrated` not empty stores the state again. The old shapes are read for as long as version 1 is.

## The landing rows

`@n-uf/docking/testing` is the conformance suite of the model. A `CaseRow` is plain data: a dock state, the `settings` it runs at, the `gestures` a person makes (`press`, `move`, `release`, `key`, `click`, `resize`, `scroll`, `hold`), and the layout expected after them, with optional DOM checks, checkpoints, stored-form and stops expectations. `runCase(row, host)` plays one on a `CaseHost` (`load`, `perform`, `layout`, and optionally `root`, `stored`, `stops`) and says what differs; a check the host cannot make is skipped and listed. `createReferenceHost()` is the in-memory reference host: every row passes on it except the DOM checks and the rows that need a drag intent (a host that picks at the point alone skips those). `CASES` is every row; `CASE_GROUPS` lists the groups.

The **landing rows** (`LANDING_CASES`) are the same idea for `lanes()` with a landing model: a dock state, an item, a pointer path at a speed and what must hold on every frame (the lane held, regions never shown, the landing within a bound of the pointer, no guide where nothing lands), on the last frame and in the layout after the release; `home: true` says the item ends where it began. A host plays a path at its own frame rate and reports its frames (`LandingCaseHost.play`); `runLandingCases` judges them with `landingIssues`. `createLandingHost({ landing, stretchPositions })` is the reference host. Every landing row runs on every host: a row carries no library version.

A row's `moving.hand` checks the hand rule ([decision 0001](decisions/0001-the-hand-rule.md)): while a lane holds, the landing is the nearest landing in its lane to the pointer, and lies within `handBound(g)` px of it, `max(48, g / 2 + 6)` (`max(56, g / 2 + 6)` on the single frame before a hop). `g` is the gap along the lane between the facing edges of the two adjacent landings the pointer lies between, 0 over a landing. The floor and the margin are `HAND_TRAIL`, `HAND_TRAIL_BEFORE_HOP` and `HAND_MARGIN`; a hand faster than `HAND_FAST` px/ms may leave a hop that reflows the window for later.

The pick rule is an input, never an import: `createReferenceHost({ pick: targetAt })`, `resolvePlace(…, targetAt)`.

## Principles

| Principle | Enforced by |
| --- | --- |
| **Pure.** State in, rects out; no DOM, timer, global clock or framework in either entry. | `scripts/check-dist.mjs` checks the built package for host globals and DOM types, and that it imports only its own chunks and `@n-uf/placement` |
| **Apart from motion.** Docking and motion compose through the shared target shape; neither entry imports anything from motion, its types included. | dependency rules `docking-not-motion`, `motion-not-docking`; `scripts/check-dist.mjs` fails on a built file, type definitions included, that names `@n-uf/motion` as a module |
| **On the general layer, through its entries.** Docking stands on `@n-uf/placement`'s public entries; placement never imports docking. | dependency rules `docking-placement-entries-only`, `placement-not-docking`; `cross-folder-via-index`, `no-circular` |
| **One owner per rule.** A window-level rule is written once, in `@n-uf/docking`. | `test/target-model.test.ts` and `test/sweep.test.ts` sweep random windows against the one model |
| **A change that cannot apply returns its input.** `after === before` says nothing changed. | `test/changes.test.ts` |
| **Reads never throw.** A stored form that cannot be read gives the base back with a reason. | `test/changes.test.ts` |

## The SDK by entry point

Four entry points ship, each a file the `exports` map names. All are pure ES modules and share `@n-uf/placement`'s shapes. The tables below say what each export is for and the rule behind it; [sdk.md](./sdk.md) lists every signature and type field.

| Entry | Role |
| --- | --- |
| `@n-uf/docking` | One model of a whole window: the dock state, solve, the changes, the dividers. A host that docks and floats starts here. |
| `@n-uf/docking/drag` | A drag of one item: `dockDrag`, lanes, targets, refusals, the grab, the target ids. |
| `@n-uf/docking/storage` | A dock state stored and read back. |
| `@n-uf/docking/testing` | Conformance rows, runners and reference hosts that a host's test suite plays against the model. |

A host writes its items' forms in `@n-uf/placement/stack`'s vocabulary (the type `StackForm`), and adds `@n-uf/placement/tiling` to tile documents or panes and `@n-uf/placement/popup` to place a popup.

### Entry: root

`import { solve, moveTo, dividers, … } from "@n-uf/docking"`. One model of a whole window. Pure; nothing is module-global.

Every export of the [drag](#entry-drag) and [storage](#entry-storage) entries is still exported here too, deprecated: import it from its entry, as the root drops it in a later release.

| Export | What it gives | The rule a consumer relies on |
| --- | --- | --- |
| `DockState`, `DockEdge`, `DockItem`, `DockFloat`, `KeepClear`, `AnchoredKeepClear`, `KeepClearRegion`, `isAnchoredKeepClear`, `ColumnTemplate`, `SideBarTemplate`, `RailSpec`, `RailDropPolicy`, `ZoneAccepts`, `Kind`, `Side`, `Axis`, `Zone`, `Orient`, `RailMode`, `RailVisibility`, `FloatAnchor`, `FloatAnchorAt`, `FloatAnchorOffset` | The dock state (see The dock state). `Side` and `Axis` are `@n-uf/placement`'s, re-exported. | Plain data; a state is never mutated; declarations are the host's, state is stored. |
| `SIDES`, `ZONES`, `FLOAT_ANCHORS`, `RAIL_MODES`, `RAIL_VISIBILITIES` | The sides, zones, anchors, rail modes and rail visibilities, in order. | Closed lists. |
| `DEFAULT_FLOAT_SIZE` | The default for a float's size. | The value used when neither the item nor the call gives one. |
| `solve`, `SolveOptions`, `DockLayout`, `DockItemLayout`, `DockEdgeLayout`, `DockRailLayout`, `DockKeepClearLayout`, `DockNote`, `DockNoteCode` | The layout of a dock state: every rect, form and the axis each item lies along (`axis`), rail, the content and coded notes. | Pure; same state, same layout; `previous` makes a press reshape nothing; nothing overlaps. |
| `fitResize`, `FloatResize`, `ResizeEdges`, `ResizeLimit` | The rect a float takes when a person drags some of its edges, with the limits that bound it. | `resizeFloat(state, id, rect, moving)` commits the same rect, so the preview is the commit. |
| `anchorName`, `floatOrientOf`, `floatSizeOf`, `declaresFloatSizes` | An anchor's name; which axis and what size an item's float takes; whether the item declares `floatSizes` (only then are its floats sized per orient; one that declares none keeps the stored rect). | The model's own reading, for hosts that draw floats. |
| `moveTo`, `homeFor`, `dockHome`, `floatAt`, `foldItem`, `canFold`, `markUsed`, `keepItem`, `openItem`, `closeItem`, `raiseFloat`, `orientFloat`, `resizeEdge`, `resizeFloat`, `liftItem`, `setSide`, `setRailMode`, `mergeSideColumns` | The changes (see Changes). | Pure; an inapplicable change returns the same state object. |
| `dividers`, `resizeBetween`, `resetBetween`, `resetLengths`, `DockDivider`, `DockItem.lengths` | The dividers of an edge and the changes on them: an item's asked length (per axis) traded between neighboring open growing items, reset to the natural split, or cleared; stored with the state. | Additive: a state that declares no length lays out exactly as before; a change that does nothing returns the same state object. Given the layout on screen, the verbs read it as a value: a clone, or one stored and read back, is as good as the object `solve` returned. |
| `Place`, `DockPlace`, `ColumnPlace`, `SideBarPlace`, `RailPlace`, `FloatPlace`, `ColumnSide` | Where `moveTo` puts an item; the side a column, a rail or a side bar lies on. | A `kind` discriminates; a dock place's `at` counts the zone's items without the moved one. |
| `zoneIn` | The zone an item lies in on an edge. | The one reading `solve`, the changes and the targets share. |
| `railDrawn` | Whether a side's rail is drawn: it shows a tile or its » (every member in the » still draws it). | The one reading of "a rail shows"; `segments` alone is empty while every member is in the ». |
| `railModeOf`, `isSideBar`, `isOutsideSideBar`, `isSideColumn` | How a side's rails show items; whether a side edge is a toolbar bar, one outside the inset, or a panel column. | An edge is a toolbar bar only on a side that has a column template or a rail to tell it from a panel column. |
| `sideColumnCap` | The most columns a side may hold (`DockState.sideColumns`): `Infinity` for no cap. | The one reading of the declaration: the target rule, `mergeSideColumns`'s default and a host all go through it. Never throws. |

`fitFloat` and `FloatFit` are placement's (`@n-uf/placement/stack`); the model calls them for every float.

### Entry: drag

`import { dockDrag, lanes, targets, … } from "@n-uf/docking/drag"`. A drag of one item over a state the root solves. Pure; it never reads a pointer, a clock or a page.

| Export | What it gives | The rule a consumer relies on |
| --- | --- | --- |
| `targets`, `DockDrop`, `DropResult`, `DropPlace`, `DockDropOptions` | Every drop target for one item, each with the state and layout of its drop. | Preview equals result; every point of an accepting edge is one target or one refusal. |
| `refusals`, `refusalTargets`, `DockRefusal`, `DockRefusalTarget` | The places a drop is refused, and those as targets for a drag intent. | A release over a refusal commits nothing; the item goes home. |
| `stops` | The same targets in reading order, for "Move to" menus and arrow keys. | No home, no none; remembered per state. |
| `reservedRect` | What a fixed item keeps clear (a growing title: its natural rect). | The slot of a target never covers it. |
| `targetId`, `parseTargetId`, `placeTargetId`, `virtualEdgeId`, `TargetIdParts`, `PlaceLike`, `ColumnSide` | Build and read the id scheme of targets and refusals. | `targetId(parseTargetId(id)) === id` for every id it reads; a real edge may not take a virtual edge's id. |
| `lanes`, `DockRegions`, `DockLane`, `DockSpot`, `DockMark`, `LaneRefusal`, `LaneSlide`, `DockLaneOptions`, `EmptyLanes`, `SPOT_PITCH`, `HATCH_END`, `HATCH_EDGE` | The geometry of a docking drag as seen, for hit-testing (see Lanes); `EmptyLanes` (`"real"` or `"edge"`) is how an empty lane's marks draw. | A spot's landing is what its drop commits; stretches tile the lane; ids are unique and survive resizing. |
| `dockDrag`, `DockDrag`, `DockAfter`, `DockHeld`, `DockLaneMark`, `DockGuideFrame`, `DockGuideRef` | A drag of one item: `regions` (as seen), `home` (the item's own `{ lane, spot }` at the lift, absent for a float), `after(held)` (THE layout of a held place: the dock state a release commits, its layout, the landing, every lane's marks, a spot's stretches), `landingOf`, `spotsOf` and `guides(frame)` (see One layout). | A held frame and its commit read one layout, with the draw rule's two cases ("What a held frame draws"), except a movable grower on a bar: its held layout draws it, and its bar's neighbors, at natural length; solving the state grows it; a release commits exactly `after(release).state`; the drag fits the landing model's `LandingGeometry` and `home` as they are (`createLandingModel({ ...drag, preview })`). |
| `DockGrab`, `DockGrabForm`, `DockGrabPlace`, `DockGrabNote` | Where the pointer holds the item: a point, or a function of the form it is laid in and its size there (the reference's "The grab"). | Constant for the drag; one reading for every drop, cut and held frame. |
| `heldRect` | Where a held item lies: its grip under the pointer, kept in the float region. | The same rule the float target uses. |
| `edgeTakes`, `zoneTakes`, `zonesTaking`, `namesZone`, `ZoneDecl` | Whether an edge takes a kind anywhere, in a zone, in which zones; whether a drop on it names a zone. | The one test targets and refusals ask. |
| `DEFAULT_HIT_BAND`, `DEFAULT_STRIP`, `DEFAULT_RAIL_MAGNET`, `RAIL_STRIP_MIN`, `EDGE_ROOM_HOLD` | The defaults for a column's gap band, an empty edge's drop strip, a rail strip's magnet and least width, and a room's hold. | Each is the value used when the state leaves its field out. |

### Entry: storage

`import { storeDockState, readDockState } from "@n-uf/docking/storage"`. Pure data; where it is kept is the host's.

| Export | What it gives | The rule a consumer relies on |
| --- | --- | --- |
| `storeDockState`, `StoredDockState`, `StoredDockStateEdge`, `StoredDockStateFloat`, `StoredDockStateItem` | The stored form (see Storage). | Plain JSON-safe data, always of today's shape. |
| `readDockState`, `DockStateRead` | Its lenient reader: the state over the host's base, what it left out (`dropped`) and what it rewrote from an older shape (`migrated`). | Round-trips; never throws; `dropped` and `migrated` are always there, empty when there is nothing to list. |

### Entry: testing

`import { CASES, createReferenceHost, runCase, LANDING_CASES, … } from "@n-uf/docking/testing"`. The conformance rows and runners (see The landing rows). Pure data and logic.

| Export | What it gives | The rule a consumer relies on |
| --- | --- | --- |
| `CASES`, `CASE_GROUPS`, `caseById`, `CaseRow`, `CaseGroup`, `CaseSettings`, `CaseRequires`, `Gesture`, `GestureType`, `Checkpoint`, `DomCheck`, `DomRoot`, `LayoutExpect`, `ItemExpect`, `EdgeExpect`, `StoredExpect` | Every row, the groups, and the row shapes. | Row ids are stable, generic and unique; an integrating suite names rows by them. |
| `runCase`, `runCases`, `runCaseAsync`, `runCasesAsync`, `CaseHost`, `AsyncCaseHost`, `CaseResult`, `defaultItemSelector`, `layoutIssues` | Play rows on a host and say what differs. | A check the host cannot make is skipped and listed, never silently passed. |
| `createReferenceHost`, `ReferenceHost`, `ReferenceHostOptions`, `LIFT_THRESHOLD`, `END_REACH` | The in-memory reference host. | Every row passes on it except DOM checks and rows that need a drag intent. |
| `resolvePlace`, `resizeStep`, `withRefusals`, `AimArea`, `PickRule`, `PickCandidate` | The pure steps a host needs: aim a gesture's place with `targets()`, play a `resize` gesture, add the state's refusals to a pick rule. | The pick rule is an input (`@n-uf/motion/drag`'s `targetAt`), never an import. |
| `g` | A short constructor for gestures in rows. | |
| `idRenames`, `mapGesture`, `mapLayout`, `mapPlace`, `mapState`, `mapStored`, `IdMap`, `Rename` | Map a row's ids to a host's own names and back. | Mapping is one to one; the row's expectations stay as written. |
| `WINDOW_A`, `WINDOW_B`, `WINDOW_BARE`, `winState`, `WinSpec`, `WinOptions` | The two reference windows the rows use, and the function that makes their dock states. | |
| `LANDING_CASES`, `LandingCase`, `LandingCaseFrame`, `LandingCaseGuide`, `LandingCaseHost`, `LandingCaseResult`, `LandingPlay`, `LandingModelLike`, `LandingRegionName`, `LandingRule`, `runLandingCases`, `landingIssues`, `createLandingHost` | The landing rows and their runner and reference host. | The landing model comes in as an input (`createLandingHost({ landing })`); every row runs on every host. |
| `handBound`, `HAND_TRAIL`, `HAND_TRAIL_BEFORE_HOP`, `HAND_MARGIN`, `HAND_FAST` | The hand rule a row's `moving.hand` checks: the bound `max(48, g / 2 + 6)` px (56 on the frame before a hop), its floor and margin, and the speed past which a hop may wait. | [Decision 0001](decisions/0001-the-hand-rule.md). |
| `nearGuideIssues(row, frames, before?, stretchPositions?)`, `NEAR_REACH` (12) | The Near guides' rule as a check over a row's frames: on every frame that shows a guide of lane L, L holds the pointer, or L is pending, or the pointer is in open space within `NEAR_REACH` of L. A row asks for it with `moving.nearGuides`. | A host reports `pending` on its frames (the landing model's `pending`) for the rule's second clause. |

## Glossary

The repo's glossary page (`apps/lab/src/pages/glossary.html`) fixes the words; this page uses them.

| Term | Meaning |
| --- | --- |
| **stage** | The window's inner rectangle in px: the area everything is laid out in. |
| **content** | What is left of the stage after bars, columns, rails and reserved space: where documents are drawn. |
| **dock state** | The whole window as one plain-data model (`DockState`): the stage, its edges, the items on them, the floats and the rects kept clear. |
| **edge** | A stack of items along one side of the stage: a bar (runs across) or a column (runs down). |
| **ring** | An edge's distance from the window's side: 0 is outermost. |
| **bar**, **column** | A horizontal edge holding toolbar groups; a vertical edge holding panels and toolbar groups, with its own width. |
| **rail** | A thin strip along a side with one tile or title per collapsed panel or column. |
| **chrome** | Window UI that is not content (title bar, toolbars, controls). Floats and drop targets keep clear of the rects the host lists for it (`DockState.keepClear`). |
| **host** | The app that embeds the library and feeds it input. |
| **item**, **kind** | Something placed on an edge; the host's category for it (panel, group, title). An edge accepts only the kinds it lists. |
| **form**, **form ladder** | One size and shape an item can take; an item's forms, largest first. As room runs out it steps down one rung at a time, and climbs back in the exact reverse order. |
| **give way** | To yield space in a fixed order when the stage is too small. It never writes the user's own collapsed state. |
| **fold** / **collapse**, **expand** | The reversible act of shrinking an item to a smaller form and back (`foldItem`, `canFold`, `foldedBy`). |
| **kept** | An item marked to give way after every unkept one, in each step: it shrinks after them and folds after them. It still shrinks before any column folds. |
| **gives way last** | A panel the host declares (`givesWayLast`): its column neither shrinks nor folds while a column without one can still give way. A declaration, never stored. |
| **zone** | One third of an edge's length where items align: `start`, `center`, `end`. |
| **float** | An item that is not docked: drawn above the content at its own rect. |
| **drop target** | Any place a dragged item can land. |
| **hit** | The region where the pointer counts as being over a target. |
| **slot** | The rect the dropped item will occupy: the landing rect. |
| **insertion point** | The position between two items where a drop inserts. |
| **refusal** | A place that cannot take the item; a release over it goes home. |
| **home** | The item's own place when a drag starts. Dropping there changes nothing. |
| **grip** | The control you press to move a panel or toolbar group. |
| **lane**, **spot**, **landing**, **grab**, **mark** | A lane is one edge (or a virtual one) that takes the held item; a spot is a place a drop there lands, with its landing rect; the grab is where the pointer holds the item; a mark is a place guide drawn in a lane (`line`, `box`, `hatch`). |
| **pane** | One item of a tiling. Not a "tile", which is a rail's icon form. |

## Considered, not part of the design

- **Importing motion for the pick rule.** The dependency rules and the build check forbid it (`docking-not-motion`, `scripts/check-dist.mjs`). The pick rule and the landing model come into the conformance code as inputs; the reference host's default pick is its own copy of the rule, held equal to motion's `targetAt` by a test.
- **Release bookkeeping in the testing entry.** Library versions a row requires, a deadline and a ratchet on the skipped count were considered and left out: every row runs on every host, and a host that can't play one says so as a skipped check.
- **Cutting lanes at the item's middle, with no grab.** `test/lanes-landing.test.ts` shows that without the grab the press point can miss the item's own place when the item was pressed near an end; that is why `lanes()` takes `grab`.
