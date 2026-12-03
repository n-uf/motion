# 0020: A rest no frame drew counts for nothing at the release

*In progress: built on a branch, not yet on `live/motion`.*

Both drag models (the landing model and the drag intent) take a release point that differs from the last frame's as
one more sample. That sample is no frame: nothing draws it before the host commits what it answers. When it comes the
hand's rest gap or more after the last frame, it counts where the pointer went and none of the time between. A slow
page docks late, on the next frame it draws, never on a rest it never drew.

## Context

A replay on a throttled page found a hand that rested 159 ms over a rail with no frame drawn between its last move and
the release. The host on that path commits the last drawn frame, so it went home: the safe direction. Motion's own
release contract did not hold that line. A host that hands `release` the pointer-up point got a different answer for
the same rest depending on a pixel:

- Landing model: after a rest of `gap` (40 ms) or more the hand starts again, and the step across the gap is unknown
  unless it is a crawl of 3 px or less (decision 0014). A release 1 to 3 px from the last frame's point after an unseen
  rest was such a crawl, slow enough for the still gate, the column's first-slow-step rule and the settle after a fling.
  It docked in a lane no frame had shown entered. A release at the very point went home.
- Drag intent: every gate that reads time (the arm dwell of a spring-loaded target, the aim dwell, the switch hold, the
  room, the gap grace) ran on to the release's clock. A dwell started on drawn frames armed on the release's own sample.

What was weighed:

- **What "a frame drew the rest" means.** The unseen time is measured from the last `update` of any kind, not from the
  pointer's last move. Whatever a rest earned while frames drew it, it earned on a drawn frame, which the host showed. A
  rule that let any frame drawn during the rest count the whole rest up to the release still docked where no frame
  showed the room (one frame 16 ms into a 400 ms rest was enough).
- **The threshold.** The hand's own rest gap: `min(40, gates.pause)` ms for the landing model, 40 ms for the drag
  intent. Under it a release sample is a sample like any, as before (a release a few ms after the last frame, the
  common case, keeps its last jump). Up to 39 ms of unseen time can still finish a time gate: accepted.
- **How each model blinds the sample.** The landing model reads the sample's step as unknown and adds nothing to a slide
  with it (a crawl over the gap may read as frames the host lost, the hand steady). Geometry still answers: within the
  held lane the point picks its spot, though a change that reflows the window then waits for `trail`; a jump out lets
  the lane go; the lift zone is home. The drag intent stamps the sample at the last frame's time: every time gate stops
  at once, and the move still picks the target under it. It keeps the speed the last frame read: read over no time,
  its move would read fast, end the aim, hide the shown target and land the one under the pointer that no frame
  showed (a 1 px crawl from a target shown into its neighbour did). Its gap grace stays as the last frame left it.
- **The consumer's own sample.** A host that calls `update` itself at the release time, right before `release`, makes a
  frame the model cannot tell from a drawn one. That host must not: the release is `release`'s to sample.

## Decision

`release(point, time, …)` at a point that differs from the last `update`'s takes it as one more sample, as before. When
`time` is the hand's rest gap or more after the last `update`, that sample counts none of the time between: the landing
model reads its step as unknown and adds nothing to a slide; the drag intent stamps it at the last `update`'s time and
keeps the speed that update read.

## Consequences

- A slow page docks late, never falsely; a still release and a crawl after the same unseen rest land alike.
- A host that releases at the last frame's point and time (most do) sees no change.
- Checked by `packages/motion/test/release-unseen-rest.test.ts` over generated frame timelines, with its red controls in
  `packages/motion/scripts/release-rest-mutants.mjs`.
