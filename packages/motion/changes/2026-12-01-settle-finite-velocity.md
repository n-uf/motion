- Every settle now takes a velocity that is not a finite number as 0. NaN used to make the value NaN, and an infinite
  velocity away from the target made it infinite; an infinite velocity toward the target, which was capped at the
  launch speed, is 0 now too.
