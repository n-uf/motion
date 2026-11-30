- The landing model: no distance that reaches into a lane is more than a third of that lane's thickness. A new optional
  margin, `laneShare` (a third in `LANDING_MARGINS` and `LANDING_TOUCH_MARGINS`), caps the depth gate
  (`min(depth, laneShare × thickness)`) and the held lane's exit margin into a lane that touches it
  (`min(exit, laneShare × thickness)`, the other lane's thickness). A toolbar resting at the middle of a 24 px title bar
  now enters it and shows its guide there, where the 12 px hold used to keep it in the strip below. Lanes of 36 px or
  more (48 with the touch margins) keep the 12 px hold, and lanes of 24 px or more the 8 px depth; a lane that doesn't
  touch the held one, open space and the far refusal keep the full `exit`. At a corner the thinnest touching lane's third
  sets the margin, and each touching lane is entered only by its own gate. A place that takes nothing gets the same cap:
  where no touching lane lies under the pointer, the hold reaches at most a third into a blocked or refused rect that
  touches the held lane (its thickness the way the pointer reaches into it: across a bar beside the held lane, along a
  rect past its end), so a full title bar, which is no lane, shows "Can't go here" from its middle third on; such a rect
  that doesn't touch the held lane keeps the full `exit`. Between two columns with a gutter that takes nothing, the
  column you leave lets go a third into the gutter (4 px of a 12 px gutter), and once the pointer has been seen there, a
  release before the next column is entered goes home instead of floating at the pointer (a step that jumps the whole
  gutter between two frames floats as before). The cap only lets go sooner. A share that isn't a positive number takes the default.
