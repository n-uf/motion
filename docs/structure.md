# Project structure

**What this page is.** How the repository is laid out: the packages and their entries, the layers inside each package
folder by folder, the direction every import may take, where the tests, the conformance suites, the old-vs-new
recorders and the lab live, and how a release is cut. The concept is [concept.md](./concept.md); every public type and
signature is in [sdk.md](./sdk.md).

## The workspace

A pnpm workspace (`pnpm-workspace.yaml`: `packages/*` and `apps/*`), Node 22 or later.

| Folder | What it is | Published |
| --- | --- | --- |
| `packages/motion` | `@n-uf/motion`: how things move. One runtime dependency, `alien-signals`. | npmjs and GitHub Packages |
| `packages/placement` | `@n-uf/placement`: where things fit. No dependency. | npmjs and GitHub Packages |
| `packages/docking` | `@n-uf/docking`: where panels and toolbars dock. One runtime dependency, `@n-uf/placement`. | npmjs and GitHub Packages |
| `apps/lab` | The lab (`motion-lab`, Vite, on port 3060): working pages and the checks that play them. | no |
| `docs/` | The concept, the design and reference pages, the SDK listing, this page, [decisions](./decisions/) and [proposals](./proposals/). | no |
| `scripts/` | The repository checks and the release helpers (below). | no |
| `record/` | The shared part of the old-vs-new recorders (`canon.ts`, `config.ts`). | no |
| `.changes-expect/` | Old-vs-new expect files: the outputs a change means to move. | no |

## Packages and entries

Each entry is a file the package's `exports` map names; a published package points the same entries at `dist/`.

| Entry | File | Purpose |
| --- | --- | --- |
| `@n-uf/motion` | `packages/motion/index.ts` | Everything host-free: re-exports the six folders below, the shapes and `shapeEquals`. |
| `@n-uf/motion/clock` | `src/clock/index.ts` | The clock port, the fake clock, the frame loop, the coalescer. |
| `@n-uf/motion/signals` | `src/signals/index.ts` | `signal`, `computed`, `effect`, `batch`. |
| `@n-uf/motion/values` | `src/values/index.ts` | Animators, the settle curve, easing, `motionValue`, `shapeEquals`. |
| `@n-uf/motion/gestures` | `src/gestures/index.ts` | The recognizer, modifier keys, wheel rules, the timed machines. |
| `@n-uf/motion/drag` | `src/drag/index.ts` | The drag intent, the pick, lift and grip, preview plans, guide rects, the landing model. |
| `@n-uf/motion/layout` | `src/layout/index.ts` | Layout motion, the held item, `anchoredMorph`. |
| `@n-uf/motion/testing` | `src/testing/index.ts` | Frame-sampled checks of the motion rules, and the fake clock. |
| `@n-uf/motion/browser` | `packages/motion/browser.ts` | The browser clock, the reduced-motion query, the DOM writers, the paged swipe on an element (`pagedSwipeOn`). Not in the root. |
| `@n-uf/placement` | `packages/placement/index.ts` | Shapes, geometry, `Side`, `Axis`, `Target`. |
| `@n-uf/placement/stack` | `src/stack/index.ts` | One edge: cut, fit, ladders, dividers, drop places, float fit. |
| `@n-uf/placement/tiling` | `src/tiling/index.ts` | Panes dividing an area, the drop rules, `tilingDrag` (its layout half and its hit half), the split tree and the order layouts as solvers. |
| `@n-uf/placement/popup` | `src/popup/index.ts` | The popup positioner. |
| `@n-uf/placement/solver` | `src/solver/index.ts` | A drag over any layout model: `PlacementSolver`, `placementDrag`, the zone map and the hold. |
| `@n-uf/placement/strip` | `src/strip/index.ts` | A scrolling strip of columns, as a solver. |
| `@n-uf/placement/testing` | `src/testing/index.ts` | The conformance runs: every solver's, and the split tree's. |
| `@n-uf/docking` | `packages/docking/src/index.ts` | One model of a whole window. It still re-exports the next two entries' names, deprecated. |
| `@n-uf/docking/drag` | `src/drag/index.ts` | A drag of one item: `dockDrag`, `lanes`, `targets`, refusals, stops, the grab and the target ids. |
| `@n-uf/docking/storage` | `src/store/index.ts` | The stored form: `storeDockState`, `readDockState`. |
| `@n-uf/docking/testing` | `src/testing/index.ts` | Conformance rows, landing rows, runners, reference hosts, type checks. |

## Layers inside each package

Within a package a folder reaches another folder only through its `index.ts` (`cross-folder-via-index`), and nothing
imports in a circle (`no-circular`). The layers below are read from the imports.

### `@n-uf/motion`

```mermaid
flowchart BT
  shared["src/shapes.ts, keys.ts, double-click.ts, translate.ts: Point, Rect, ModifierKey, isHeld, DOUBLE_CLICK, translateSettle (internal)"]
  clock["src/clock"]
  signals["src/signals (alien-signals/system)"]
  values["src/values"]
  gestures["src/gestures"]
  layout["src/layout"]
  drag["src/drag"]
  testing["src/testing"]
  browser["browser.ts, src/browser: the only host access"]
  values --> clock
  values --> signals
  gestures --> clock
  gestures --> signals
  layout --> clock
  layout --> values
  browser --> clock
  browser --> layout
  browser --> gestures
  values --> shared
  gestures --> shared
  layout --> shared
  drag --> shared
  testing --> shared
  testing --> clock
```

- `src/clock`: the port (`port.ts`), the fake clock, the frame loop (`frame-loop.ts`, its types in `types.ts`), the
  coalescer.
- `src/signals`: the one signal graph, on `alien-signals/system` (`graph.ts`), and the values made on it (`signals.ts`).
- `src/values`: the animator interface, spring, tween, settle, the scalar step, easing, `reveal`/`popIn`,
  `motionValue`.
- `src/gestures`: the recognizer, modifiers, wheel rules, the machine runner, the dwell, touch-press and paged-swipe
  machines (with its own `__tests__`).
- `src/layout`: layout motion (`motion.ts`) and one of its items (`item.ts`), the held item (`held.ts`), `anchoredMorph`.
- `src/drag`: the shape both drag models fit (`model.ts`, `DragModel`), the pointer readings they share
  (`kinematics.ts`, internal), grip and lift (`grip.ts`), preview plans, guide rects, and the two models, each a folder
  over one state record (`state.ts`) that the steps of its `update` read and write:
  - `intent/`: the pick (`pick.ts`), spring-loading and the held keys (`arm.ts`), the hold, what shows and the release
    (`model.ts`).
  - `landing/`: lane geometry (`lanes.ts`), a sample's step and paths (`sample.ts`), the lane and spot it holds
    (`choose.ts`), the lanes whose guides show (`guides.ts`), the frame and the release (`model.ts`).
- `src/testing`: the frame checks, and the fake clock from `src/clock`.
- `src/browser` and `browser.ts`: the browser clock, the DOM writers, `flip`, and `pagedSwipeOn` (the paged swipe of
  `src/gestures` fed by an element's touch, wheel and scroll events).

`src/drag` imports no other folder: a host calls the drag models with a point and a time.

### `@n-uf/placement`

- The root: `src/geometry.ts` (the shapes and their geometry), `src/side.ts` (`Side`, `Axis`), `src/target.ts`
  (`Target`), re-exported by `index.ts`.
- `src/stack`: the edge cut (`cut.ts`), the form and stack model with its flag readers (`model.ts`), `controlLadder`
  (`ladder.ts`), the solver (`layout.ts`), asked lengths and dividers (`divide.ts`), one edge's drop places (`gaps.ts`),
  the float fit (`float-fit.ts`).
  - The model's parts: the form kinds and their traits, `FORM_KIND_TRAITS` (`kinds.ts`), words that wrap (`wrap.ts`),
    what a fit holds (`fit.ts`).
  - The solver's parts: the cross size and least length of the chosen forms (`measure.ts`), what carries over from the
    fit before (`previous.ts`), the length shared among the items, and read back from a fit (`sizes.ts`), the squeeze of
    a stack that doesn't fit (`squeeze.ts`), the rects (`place.ts`).
- `src/solver`: the interface of a layout model (`types.ts`), the drag over it (`drag.ts`), its zone map and hold
  (`hit.ts`) and the polygons they read (`polygon.ts`).
- `src/tiling`: order layouts (`order.ts`) and their solver (`order-solver.ts`), the split tree and its changes
  (`split.ts`), its layout (`tree-layout.ts` over `layout/`, folding in `fold-plan/`), a change's (`change.ts`), start
  ratios (`natural.ts` over `spare/`), the drop rules (`drop.ts`), pane regions (`regions.ts`, their polygons included),
  targets (`targets.ts`), `giveWay`, `neighbor`, and the tiling drag: `drag.ts` (`tilingDrag`) and `hit/` (its hit half)
  over `split-solver/` (the split tree's places, their zones and the run-neighbor rule), `reference.ts` (`splitTreeOps`),
  and `conformance/` (the split tree's runs, public on `/testing`; `deprecated.ts` keeps their names here for one
  release).
- `src/strip`: the scrolling strip's solver.
- `src/popup`: the positioner.
- `src/testing`: `placementConformance` and its brute-force zone rule (`rule.ts`), and the split tree's runs re-exported.
- `src/harness.ts`: the tally and the seeded numbers the conformance runs share. No runtime module reads it.

`stack`, `solver` and `popup` stand on the root alone (`stack-root-only`, `solver-root-only`, `popup-root-only`);
`tiling` and `strip` on the root and `solver`, never on each other (`tiling-solver-and-root-only`,
`strip-solver-and-root-only`); nothing at run time reads `testing` (`placement-testing-not-runtime`).

### `@n-uf/docking`

```mermaid
flowchart BT
  model["model/: the dock state's types and constants"]
  helpers["helpers/, ids.ts: readings of the state (zones, forms, rails, floats), and the target ids"]
  solve["solve/: the layout"]
  changes["changes/, float-resize.ts, dividers.ts: changes"]
  store["store/: the /storage entry"]
  aim["aim.ts, grab.ts, slide.ts: the aim order, the grab, the sliding range"]
  targets["targets/: targets, refusals and stops"]
  lanes["lanes/: the places as lanes of spots, and their marks"]
  drag["drag/: the /drag entry, dockDrag, one layout per held place"]
  index["index.ts: the root entry"]
  testing["testing/: rows, runners, reference hosts"]
  placement["@n-uf/placement (root and /stack)"]
  helpers --> model
  solve --> helpers
  changes --> solve
  store --> changes
  aim --> changes
  targets --> aim
  lanes --> targets
  drag --> lanes
  index --> drag
  index --> store
  testing --> index
  model --> placement
```

Each folder is read through its `index.ts`.

- `model/`: the shapes, one file per thing: the state (`state.ts`), an edge with its templates and rails (`edge.ts`), an
  item and its float (`item.ts`), the layout and a solve's options (`layout.ts`), the defaults (`constants.ts`).
- `helpers/`: what the shapes tell on their own: zones and the kinds they take (`zones.ts`), edges (`edges.ts`), an item's
  forms and its fold (`forms.ts`), floats (`floats.ts`), hidden edges and what they lend (`view.ts`), the templates of new
  edges (`templates.ts`). A form is read by placement's flag readers (`formRail`, `formPanel`, `formWraps`, ...), never by
  its kind.
- `ids.ts`: the one id scheme of targets and refusals, and `parseTargetId`.
- `solve/`: `solve` (`index.ts`) over a draft (`draft.ts`): the cut and the edges (`edge.ts`, `bars.ts`, `columns.ts`,
  `sides.ts`, `rails.ts` with the rail's » in `rail-menu.ts`, `order.ts`), give-way by height (`bar-giveway.ts`), insets,
  the keep-clear resolver (`keep-clear.ts`), floats and notes.
- `changes/`: the state's pure changes: an item's own (`items.ts`), lifted (`lift.ts`), moved and sent home (`move.ts`) to
  a place (`places.ts`), a new column or side bar (`insert.ts`), the edges as a list (`edges.ts`), floats (`float.ts`).
  Beside it, `float-resize.ts` (`fitResize`) and `dividers.ts`.
- `store/`: written (`write.ts`), read back over a base (`read.ts`), and what an older store still has (`migrate.ts`).
- `aim.ts`: the aim order, `aimOrder`, that both `targets/` and `lanes/` cut by; `grab.ts`: where the pointer holds the
  item; `slide.ts`: the sliding range over free room, and how a neighbor gives way (`givesWay`).
- `targets/`: one generation of a drag (`generate.ts`): the edges a drop can take (`edges.ts`, `kinds.ts`), a side's
  virtual ones (`lines.ts`, `rail-stops.ts`, `rail-strip.ts`, `sides.ts`), a fixed item's (`anchor.ts`) and the float
  (`float.ts`), the landings and the cuts between them (`landings.ts`), the tiles (`tile-edge.ts`), clipped (`clip.ts`),
  space ownership (`ownership.ts`), the filter (`filter.ts`), the least hit (`min-hit.ts`), what they become (`emit.ts`),
  and the stops (`stops.ts`).
- `lanes/`: a drag's base, its raw spots and lanes (`base.ts`, `build.ts`): one lane (`lane.ts`), the free stretches and
  the spots over them (`stretches.ts`, `sliding.ts`), a new side bar's line (`side-bars.ts`), where a lane is drawn and
  hit (`zones.ts`), the marks (`marks.ts`), settled between lanes (`settle.ts`), and the lanes over one layout
  (`drawn.ts`).
- `drag/`: `dockDrag` (`dock-drag.ts`), and the entry that gathers it with `lanes/`, `targets/`, the grab and the ids.
- `testing/`: the conformance rows (`rows-*.ts`), the landing rows (`landing-cases.ts` on `landing-windows.ts`, their rules
  in `landing-rules.ts`), the runner and the reference hosts (`run.ts`, `host.ts`, `landing-host.ts`) and the reference
  windows (`windows.ts`, `world.ts`). It reads the root, `drag/`, `lanes/` and `solve/`, and nothing of motion.

## Dependency direction

```mermaid
flowchart LR
  motion["@n-uf/motion"]
  placement["@n-uf/placement"]
  docking["@n-uf/docking"]
  lab["apps/lab"]
  docking -- "public entries only" --> placement
  lab --> motion
  lab --> placement
  lab --> docking
```

The rules, in `.dependency-cruiser.cjs`, run by `pnpm dirt` against a ceiling of zero:

| Rule | Forbids |
| --- | --- |
| `placement-not-motion`, `motion-not-placement` | Either of the two importing the other. |
| `motion-not-docking`, `placement-not-docking` | Motion or placement importing docking. |
| `docking-not-motion` | Docking importing motion, its types included. |
| `docking-placement-entries-only` | Docking importing placement past its public entries. |
| `packages-not-apps`, `apps-public-entries-only` | A package importing an app; an app importing past a package's entries. |
| `cross-folder-via-index`, `no-circular` | A folder reaching into another's files; an import cycle. |
| `stack-root-only`, `popup-root-only`, `solver-root-only` | One of these placement folders importing another. |
| `tiling-solver-and-root-only`, `strip-solver-and-root-only` | Tiling or the strip importing any placement folder but the solver's entry. |
| `placement-testing-entries-only`, `placement-testing-not-runtime` | Placement's testing entry reading past the public entries; runtime code reading the testing entry or a conformance run (`/tiling`'s deprecated names are the one exception, for one release). |

Each package's `scripts/check-dist.mjs` (run by its `build`) checks the built files the same way: no host globals or DOM
types outside motion's browser entry, imports only of its own chunks and its declared dependencies, and one signal
graph in motion's build.

## Tests and checks

| What | Where | Run by |
| --- | --- | --- |
| Unit and property tests | `packages/<pkg>/test/*.test.ts` (vitest); motion's gesture tests also in `src/gestures/__tests__` | `pnpm --filter <pkg> test` |
| Docking's sweeps (the heaviest files, listed in its `vitest.config.ts`) | `packages/docking/test` | `pnpm --filter @n-uf/docking test:sweep` (its `test` skips them) |
| The purity guards | `test/guard.test.ts` in motion and placement; each package's `scripts/check-dist.mjs` | `pnpm check` |
| Benchmarks | `packages/motion/bench` (signals, with `RESULTS.md`), `packages/placement/bench` | `pnpm bench` |
| Repository checks | `eslint.config.mjs` (lint, type-aware where a tsconfig covers the file); `scripts/`: `dirt.mjs` (dependency rules, duplicate code by jscpd, unused code by knip, against `dirt-baseline.json`, which only goes down), `sdk-drift.mjs` (every exported name is listed in [sdk.md](./sdk.md)), `dist-type-leaks.mjs` (types a public signature names and no entry exports, against `dist-type-leaks-baseline.json`, which only shrinks), `check-calver-ranges.mjs` (no `^` or `~` on an `@n-uf/*` range), `public-words.mjs`, `terminology.mjs`, `changelog.mjs` | `pnpm lint`, `pnpm dirt`, `pnpm sdk-drift`, `pnpm dist-type-leaks`, `pnpm calver-ranges`, `pnpm public-words`, `pnpm terminology`, `pnpm changes` |

`pnpm check` runs the type checks, the tests, the builds with their dist checks, the lab's type check and the repository
checks; `pnpm check:quick` is the same without docking's sweeps. CI runs the two as parallel jobs on a pull request that
is not a draft.

### Conformance suites

A conformance suite is shipped in a public entry, so a host runs it on its own implementation with no test runner:

- **`@n-uf/docking/testing`**: the conformance rows (`CASES`, played with `runCase` on a `CaseHost`), the landing rows
  (`LANDING_CASES`, played with `runLandingCases` on a `LandingCaseHost`), the reference hosts (`createReferenceHost`,
  `createLandingHost`) and the hand rule's bound (`handBound`).
- **`@n-uf/placement/testing`'s `placementConformance`**: the properties every solver's drag has
  (`PLACEMENT_PROPERTIES`), over every subject and place of a host's states. A required property never checked fails the
  run.
- **`@n-uf/placement/testing`'s `tilingConformance`**: the tiling drag's properties (`TILING_PROPERTIES`) over every
  subject of a host's trees and every held place, on the host's own `TilingTree` adapter.
- **`@n-uf/placement/testing`'s `tilingHitConformance`**: the properties of `TILING_HIT_PROPERTIES` over every subject
  of a host's trees and both bases, on the same adapter, its `parts` included.

The library's own tests run them on the reference implementations. Placement imports nothing of motion, so the fit of
the hit to the drag intent is pinned by a type check in `packages/placement/test/tiling-hit.test.ts` (it imports
motion's types only): `TilingHitTarget` is a `DragTarget`, `TilingHitIntent` is the intent's options in whole and
`TilingHitFrame` reads its frame as given. The lab's Tiling drag page checks the rest at run time: the place read through
the intent is the pure hold's.

### Old vs new

`pnpm old-vs-new <base>` records the public outputs of the three packages at a base commit and at the head over a fixed
corpus and prints, per package and per output kind, how many cases are the same and how many changed. The recorders are
`packages/<pkg>/record/<pkg>.record.ts` (each with its own vitest config) on the shared `record/canon.ts` and
`record/config.ts`; a change that means to move outputs lists them in `.changes-expect/<slug>.json`. Placement's
recorder covers the tiling drag's hit half (`tiling-hit`: the place each point of a fixed grid reads with nothing held,
on both bases), which a later change to the hit is proven against. The full contract is [old-vs-new.md](./old-vs-new.md).

## The lab

`apps/lab` (`pnpm lab`, on `http://localhost:3060`) is a Vite app, never published, that imports the packages through
their public entries only.

| Page | Source | What it holds |
| --- | --- | --- |
| Overview, Glossary | `src/pages/overview.html`, `glossary.html` | The tour, and the words every page and doc uses. |
| Settle and tiling | `src/pages/tiling.html`, `src/main.ts` | A tiling stage whose windows are the items of one layout motion (master, dwindle, columns, grid), with the drop previews. |
| Drag intent and previews | `src/shell/pages.ts`, `src/docwin/` | The drag intent's cases on the Document window. |
| Tiling drag | `src/pages/tiling-drag.html`, `src/tiling-drag/` | A host of `tilingDrag` over the reference adapter, with presets (a held swap reopening the old place, a straight drag onto a neighbor); Snap to slot hit-tests the base and Indicator the lift, and which place the pointer holds is the library's (`drag.hit`). Headless: `window.__tilingDrag`. |
| Document window | `src/pages/docwin.html`, `src/docwin/` | The reference host of `@n-uf/docking`: panels, toolbars and floats in a window; every conformance row plays on it, and its presets (one per rule: one layout, one preview, keep-clear, growers, the side strip, ...) are tried by a real mouse. |
| Checks | `src/pages/checks.html`, `src/shell/checks.ts` | Runs the pages' scenarios; `window.__motionLab.runAll()` returns the results for a headless run. |

The shell (`src/shell`) holds the page list and the check runner; `src/shared` the helpers the pages share. How presets,
the headless run and the pre-render work is [lab-checks.md](./lab-checks.md).

## Releases

- **One version for the three packages,** a calendar version `YY.M.R` (the release of the month), not a semantic
  version: any release may break. `release.yml` refuses to publish when the three `package.json` versions differ.
- **Changelog fragments.** A change adds `packages/<pkg>/changes/<yyyy-mm-dd>-<slug>.md` per package it changes, the
  markdown that would go under Unreleased, and never edits a CHANGELOG's `## Unreleased`. `pnpm changes` checks them;
  the format is in the [README](../README.md#changelog-entries).
- **The bump.** `pnpm release:next-version` names the next version; `pnpm version:bump` bumps motion's version,
  copies it to the other two (`scripts/sync-versions.mjs`) and joins every package's fragments under the new version
  heading (`scripts/changelog.mjs join`), deleting them.
- **`release.yml`.** A push to `main` that changes more than docs runs `verify` (one version, then `pnpm check`) and
  then `publish`, once per package and one at a time (`@n-uf/motion` tagged `v<version>`, `@n-uf/placement`
  `placement-v<version>`, `@n-uf/docking` `docking-v<version>`, docking after placement). Each packs one tarball and
  publishes it to npmjs first, by trusted publishing (no stored token, with provenance), then to GitHub Packages, tags
  it, and may notify a downstream repository. A version already on a registry is skipped, so a re-run is safe. Every
  checkout names the run's own commit (`github.sha`), so the commit `verify` checked is the one published, and a
  re-run of an old run publishes that run's commit (`pnpm workflows` keeps it so).
- **Reusing CI's check.** CI's `record` job leaves an artifact `tested-tree-<tree>` when both check jobs passed on one
  tree (on a pull request, GitHub's trial merge). `verify` first asks `scripts/release-reuse.mjs` whether such a
  record exists for the tree it is about to publish, made under a day ago by the newest `ci.yml` run of a pull request
  from this repository, on the first attempt of a push to main; every doubt is a miss. For now it only reports
  (`REUSE_MODE: report`): the job summary says "would reuse" or "would run the full check" and why, and the full check
  always runs. When it becomes `act` is in `release.yml`'s header.
- **Branches.** Work lands on `live/motion`, the integration branch the labs and hosts run from source; a release is a
  pull request to `main` that carries the bump.
