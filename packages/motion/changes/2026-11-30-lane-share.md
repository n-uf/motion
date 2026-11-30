- The landing model: no distance that reaches into a lane is more than a third of that lane's thickness. A new optional
  margin, `laneShare` (a third in `LANDING_MARGINS` and `LANDING_TOUCH_MARGINS`), caps the depth gate
  (`min(depth, laneShare × thickness)`) and the held lane's exit margin into a lane that touches it
  (`min(exit, laneShare × thickness)`, the other lane's thickness). A toolbar resting at the middle of a 24 px title bar
  now enters it and shows its guide there, where the 12 px hold used to keep it in the strip below. Lanes of 36 px or
  more (48 with the touch margins) keep the 12 px hold, and lanes of 24 px or more the 8 px depth; a lane that doesn't
  touch the held one, open space and the far refusal keep the full `exit`. At a corner the thinnest touching lane's third
  sets the margin, and each touching lane is entered only by its own gate. The cap only lets go sooner. A share that
  isn't a positive number takes the default.
