- A paged swipe's `settling` state now has `releaseVelocity`: how fast the swipe was moving when it ended, in px per ms
  (like `peak` and `commitVelocity`), positive towards `next` like `travel`. A value's velocity is per second, so pass
  `releaseVelocity * 1000`; if you draw the page at `-travel`, pass `-releaseVelocity * 1000`, as in
  `page.set(target, { velocity: -state.releaseVelocity * 1000 })`.
- It is the travel over the swipe's last `releaseWindow` ms (new, default 50), and a window shorter than 16 ms counts as
  16 ms. Samples less than 1 ms apart count once, a sample stamped earlier than the one before it is left out, and at
  most the newest 64 are read. It is 0 when the pointer stood still for `flickRest` before the end; a wheel run ends
  `idle` after its last sample, so with the default timings it ends at 0. It is also 0 when the swipe gives way to
  something else (`block`, `scrolled`, `cancel`).
- `tracking` and `settling` keep the samples as `samples`. The new `releaseVelocity(samples, endedAt, { lookback, rest })`
  is the same rule for any gesture that ends in a throw (`lookback`: the window, in ms), and the state's field is that
  function on the state's own samples. If you draw the page as some other function of `travel`, map each sample's `travel` through it and call
  `releaseVelocity` on the result: you get the speed of what you draw. Also `RELEASE_RULE` (50 and 100 ms) and the types
  `ReleaseSample` and `ReleaseRule`.
- The new fields are optional, so states and configs written before them still compile; the reducer always sets
  `samples` and `releaseVelocity`.
