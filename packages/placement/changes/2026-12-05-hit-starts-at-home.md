- **Added:** `TilingHitOptions.start`. A hit made at a pickup starts at home: make it with `start: "home"`. A hit made
  in mid-drag starts from nothing held. With `"home"` the drag's one hold holds home before its first step, so the
  first read is the read from home at that point (on the base basis a strip is read from the lift, the frame drawn at
  home). With no home (`hit.home` is null) it starts from nothing held, as when the option is left out. The option
  counts on the drag's first `hit(basis)` call, as every hit option does. The start applies once, to the first step;
  the pure `hold(state, point)` does not read it.
- **Added:** `TilingHit.cap`, the cap the hit resolved (`TilingHitOptions.cap`, default 0.25, never below 0), read-only,
  beside the edge measure it resolved (`intent.tuning.band`).
