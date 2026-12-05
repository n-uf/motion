- **Added:** `edgeScrollStep(box, axis, point, offset, maxOffset, dt, tuning?)` and `edgeScrollDepth(box, axis, point,
  tuning?)` in `@n-uf/motion/drag`, with `EDGE_SCROLL_DEFAULTS`, `EdgeScrollTuning` and `EdgeScrollAxis`: while an item
  is held near either end of a box whose content runs past it, the content moves toward that end. Each end has a zone
  `min(24, length / 4)` px long; the speed rises linearly with the depth into it, to 800 px/s at the box's end, and the
  offset is clamped to `[0, maxOffset]`. Pure: the host passes its clock's delta and writes the offset back.
