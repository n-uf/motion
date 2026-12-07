- `./drag`, **"Can't go here" only over a place that takes nothing** (behavior change). Past the corner hold (more than
  `exit + path`, 52 px, from the held lane's hit area) inside a touching lane not entered yet, the frame was held but
  refused with nothing pending, so a host showed its tag over a lane that would take the item a moment later: on a slow
  slanted glide off a thin strip into the column beside it, for about 170 ms. It now names that lane `pending` (so a host
  shows no tag); the held lane is kept with no spot, no landing and its room closed, and a release still goes home, never
  the float. The guide goes with the spot: past the corner hold the held lane shows no guide and the pending lane's
  shows; back within `exit + path - spot` (46 px) the held spot and its guide return in the same frame. Visible change: a
  fling up a rail that did not enter it no longer shows the tag past 52 px, only the rail's guide. No shape, margin or
  gate changes.
- Docs: every distance to a lane is to the nearest of its hit rects (the code already measured it so; the docs said
  "rect" in two places).
