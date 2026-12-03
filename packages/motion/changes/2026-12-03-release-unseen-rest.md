- **Fixed (behavior):** `createLandingModel(...).release` and `createDragIntent(...).release`: a release point that
  differs from the last `update`'s, taken as one more sample, now counts none of the time no frame drew when it comes
  the hand's rest gap or more after the last `update` (`min(40, gates.pause)` ms for the landing model, 40 ms for the
  drag intent). The landing model reads that sample's step as unknown and adds nothing to a slide with it; the drag
  intent stamps it at the last `update`'s time and keeps the speed that update read. Before, a release 1 to 3 px from the last frame's point after a rest no
  frame drew docked in a lane no frame had shown entered (the landing model's crawl step), or armed a spring-loaded
  target on the release's own clock (the drag intent), while a release at the very point went home. A slow page now
  docks late, never falsely. Under the gap a release sample is read as before. See
  docs/decisions/0020-a-rest-no-frame-drew-counts-for-nothing.md.
