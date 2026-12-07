- `./drag`, **a fling up a rail no longer shows "Can't go here" past 52 px** (behavior change). An item flung up an
  empty rail from the bar it sits in, without entering the rail, showed the tag once it was more than 52 px
  (`exit + path`) from the bar. Now the rail's pending guide shows there instead, and a release still goes home.
- `./drag`, **"Can't go here" only over a place that takes nothing.** Past the corner hold (more than `exit + path` from
  the held lane's hit area), inside a touching lane not entered yet, the frame was refused with nothing pending, so a
  host showed its tag over a lane that would take the item a moment later. Seen on a slow glide off a thin line lane
  into the docked column beside it: off a line lane held as the item's home, and on a window captured from a host, where
  a rest on a new column's line and a 0.48 px/ms glide into the column showed the tag for about 270 ms. It now names
  that lane `pending` (so a host shows no tag); over that lane's own refused stretch nothing is pending and the tag
  shows, as that place takes nothing. The held lane is kept with no spot, no landing and its room closed, and a release
  still goes home, never the float. The guide goes with the spot: past the corner hold the held lane shows no guide and
  the pending lane's shows; back within `exit + path - spot` (46 px) the held spot and its guide return in the same
  frame. No shape, margin or gate changes.
- Docs: every distance to a lane is to the nearest of its hit rects (the code already measured it so; the docs said
  "rect" in two places).
