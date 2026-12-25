/**
 * The hit half of a tiling drag: which place the pointer is over. `tilingDrag(...).hit(basis)` builds it once per drag,
 * at the lift, from one layout that never changes during the drag: `"lift"` (the tree at the lift, the subject's slot
 * open) for a host that draws only marks over it, `"base"` (the subject released, the gap closed) for a host that draws
 * the landed layout of the held place. Nothing is measured or laid out anew per frame.
 *
 * - **Targets**, in `@n-uf/motion/drag`'s target shape: one body target per pane the basis draws (not the subject's own
 *   slot, not a still pane), its places the five regions of `paneRegion` (the center swaps, a side goes beside); one
 *   target per part the adapter declares on that pane (`TilingTree.parts`: a title bar, a tab strip), its place a join,
 *   a slot under the pointer giving the index; and home, the subject's lift rect, which wins over everything beneath it.
 *   A side takes an insert only for a new arrangement: on a run neighbor of the subject (next to it as a whole child of
 *   one run on the lift tree, with the same bounds across), two sides give none: the side facing the subject, whose
 *   insert gives back the lift, and the far side, whose insert repeats the swap. The far side's strip belongs to the
 *   swap. The facing side's strip is home: one place with the lift rect, a release there changes nothing, and no mark is
 *   drawn (the pane's own place). So the neighbor is a strip, a swap rectangle with a home band at its facing end, and a
 *   strip; the swap spans `neighborSwap` (0.56) across the run, and the home band is the pane's edge band on that side,
 *   never more than a quarter of the pane along the run. A tab group next to the subject reads home on the side facing
 *   it and keeps its other regions. Every other pane keeps its five regions.
 * - **Places**: a place exists when `after(place).refusal` is null. A refused zone holds nothing and falls to the target
 *   beneath it (a refused part to the pane's body), never sideways. A place whose `after` equals the lift is home; the
 *   run-neighbor rule gives the far side to the swap.
 * - **One hold rule, two measures**: the held place keeps its zone until the pointer is `edge` px past the edge of that
 *   zone's visible part (the part no zone above it covers: home, a part over a body, a slot over its part; home wins over
 *   what lies beneath it), home included; inside one pane, not over home, it also keeps until the pointer is `travel` px
 *   from where the place was taken. Any change of place takes the point anew. Each measure is at most `cap` of the held
 *   zone's extent on each axis: the edge measure per axis (a box around the zone, rounded at its corners), the travel
 *   measure as an ellipse with those two radii.
 * - **The reader**: `read(frame, point)` turns a drag intent's frame into `{ held, refused, mark }`: the held place (home
 *   included, null when nothing is held outside home), the refused place under the pointer when nothing is held, and, on
 *   the lift basis, the mark: a region of the lift layout (the target's half for a side, its outline for a swap or a
 *   join, and for a swap the wash in the open slot), never an `after` rect.
 * - **A painted strip is read as painted and moves nothing** (under a fold). The frame on screen is the lift on the lift
 *   basis; on the base basis it follows the hold: the base with nothing held, the lift at home, `after(held)` for a
 *   place. Over a rail of that frame, at the host's offset, the read names the pane painted there and the frame stays:
 *   on the lift basis nothing is held (the lift is drawn whatever is held), on the base basis the hold stays as it was
 *   (home stays home, a held place stays held and a release commits it as previewed, nothing stays nothing). Off the
 *   frame's rails the hold follows the basis's zone map, and a rail of the basis that frame does not paint plays no
 *   part: a hold inside its own keep stays, and the place is the map's. With nothing held the frame is the basis's
 *   layout, so its strips take no drop. Strips are read from the frame on screen; places from the basis's map.
 * - **A pane you see folded takes no drop** (under a fold, on the base basis). The hold does not change to a place
 *   whose pane is a strip both at the lift and in the frame drawn for the hold, unless the hold is already a place of
 *   that pane; where such a place is refused the hold stays as it is, and so does its frame. Off the strip the read
 *   names no strip (`folded` is null). It is one check on the place's pane, no geometry: a pane open at the lift, a
 *   pane the frame draws open (with nothing held the base is drawn), the lift basis and a layout without a fold are
 *   held as before. So the place beside such a pane is reached only from a frame that draws it open.
 * - **Where the hold starts**: a hit made at a pickup starts at home: make it with `start: "home"`. A hit made in
 *   mid-drag starts from nothing held. The start applies once, to the first step of the drag's one hold; with no home it
 *   is nothing held, so a host never branches on `home`. The resolved cap is `hit.cap`, beside the edge measure
 *   (`hit.intent.tuning.band`).
 *
 * The zone map and the hold rule are the core's (`placementHit` of `@n-uf/placement/solver`), over the split tree's zones
 * (../split-solver); here are the drag's one stateful hold, the reader, the rails and the marks.
 *
 * See docs/placement.md, Entry: tiling, "A tiling drag's hit half".
 */
export { createTilingHit } from "./hit";
export {
  TILING_HIT_DEFAULTS,
  type TilingBasis,
  type TilingFolded,
  type TilingHit,
  type TilingHitFrame,
  type TilingHitIntent,
  type TilingHitOptions,
  type TilingHitRead,
  type TilingHitTarget,
  type TilingHold,
  type TilingMark,
} from "./types";
