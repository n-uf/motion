# 0018: A target before a jumped rect is seen is a jump

*In progress: built on a branch, not yet on `live/motion`.*

The layout motion settles an item from where it is drawn, once a frame has seen it there. A rect placed by a jump
(`add`, `jumpTo`) that no frame has seen is not a place a glide can start from: a target given before that is a jump
too, so the first frame shows the final place.

## Context

"Settles from the drawn rect" took the drawn rect at its word, even when nothing had painted it. A host that jumps and
then corrects in one task, before the browser paints, got a glide from the first rect: one frame of a layout no state of
the host meant to show, then a slide away from it. A tiling renderer hit it at a workspace switch. The panes jump to the
new workspace's first layout, and the restored maximize lands a commit later, before the paint, so it glided in from
rects that were never on screen. The renderer carried a fix of its own, scoped to that switch. The rule speaks only of an
item's rects and the loop's frames, with no workspace and no commit in it, so it belongs here.

What was weighed:

- **What "seen" can mean.** Motion cannot see a paint. It can know that a frame of its loop ended after the rect reached
  the screen. With the browser clock that frame is an animation-frame callback, and the browser paints right after the
  callbacks. "Reached the screen" is the draw: unbatched, the item is drawn at the jump; batched (`onDraw`), when a batch
  writes it. `flush()` writes, but it ends no frame.
- **Where the frame's end is read.** A clearing task queued in the write phase ran in the middle of that phase, in the
  order tasks were queued, so a target queued after it glided from a rect not yet painted. The loop counts a frame only
  after all four phases, so a jump stamped with that count is seen once the count has grown. A target later in the
  same frame, in any phase or order, still jumps. The count is `loop.framesEnded`, which nothing resets: the frames in
  `loop.stats()` go back to 0 on `resetStats()`, so a reset could leave a jump unseen for good, make a seen one read
  as unseen when the count came round again, or make one read as seen with no frame at all.
- **Which calls are jumps.** `jumpTo` and `add`: an added item appears at once, exactly as a jump places it, and "add,
  then correct" before a paint is the commonest case. Leaving `add` out would keep the defect there. A wanted entrance
  has its own call, `glideFrom`.
- **Whose word it is.** For `hold` and `glideFrom` motion knows nothing and takes the caller's word. A held rect is
  where the pointer has the item, and the hand has been drawing it, so a drop right after a pointer move must glide. A
  dropped pane's handover is a rect another layer painted, which only the caller knows. `glideFrom`'s `from` is a FLIP's
  first, the caller's statement that it was seen. No separate "mark as seen" call: `hold` already says it.
- **The frame to see it.** An idle loop counts no frames, so without one motion could not tell a jump two seconds old
  from one two milliseconds old. It asks the loop for one frame, through `schedule` with one stable function, so a
  burst of jumps costs one frame. It is a task, not a movement.

## Decision

> **`jumpTo` and `add` say "be here". `hold` and `glideFrom` say "it is on screen here". Motion checks the first kind
> and believes the second.**

- A rect placed by `add` or `jumpTo` is **seen** once a frame of the loop has ended after it reached the screen: drawn
  (unbatched), or written by a batch (`onDraw`). `flush()` is not a frame's end. Frames ended are read from
  `loop.framesEnded`, a count `resetStats()` leaves.
- A target (`moveTo`, `retarget`) given to an item whose rect is not seen yet is a **jump**: placed there at once, at
  rest, and not seen until a frame has ended after it. `moveTo` lays the content out at the target; `retarget` keeps it
  laid out in its box while the size is the box's, as it always does.
- `hold(r)` and `glideFrom(from, to)` make the rect **count as seen**: a target after them glides.
- An unbatched jump asks the loop for **one frame**, through `loop.schedule` with one function per layout motion, so
  one task covers a burst of jumps. It is not a movement: `onActiveChange` is not called, and `idle()` does not wait
  for it. Removing, holding or gliding from the last jumped item, or `dispose`, cancels it. A batched jump already
  wakes the loop to write it.
- Under reduced motion nothing is recorded and no frame is asked for: every target is a jump already.
- **The clock's side** (on `ClockPort`): a frame is the clock's statement that what was drawn before it ended is now
  presented. The browser clock keeps it. A clock that cannot present anything (timers in a worker or on a server, a
  host's own scheduler) still ends frames, and a rect is then treated as seen after one of them.

## Consequences

- **What stops.** "Jump (or add), then target" before a frame no longer animates. The first frame shows the final
  place. A host that wants an entrance calls `glideFrom`.
- **Never hold a rect that was not on screen to get a glide.** The convention is the caller's word; motion cannot
  check it.
- **Tests and the loop.** After an unbatched jump, `loop.active`, `loop.stats().queued` and a fake clock's
  `pendingFrames` show one frame, as they show any scheduled task. `idle()` right after a jump resolves at once, and a
  target given then is still a jump. A test that changes a layout with no frame after the first draw now sees a jump:
  run a frame first (`clock.frame()`). The published examples do, and so do the scripted runs: the old-vs-new
  recorder's layout runs (`packages/motion/record/layout-runs.ts`, held by `test/record-runs.test.ts`) and the site
  hero's recorded run (`apps/web/src/demos/hero.ts`, held by `apps/web/scripts/hero.test.mjs`); each test fails when
  its run records a jump.
- **Limits.**
  - **A host change after the frame, before the paint.** A host change made after the loop's frame, in a microtask or
    in another animation-frame callback, but before the paint, sees the rect as seen. Its glide shows the jumped rect
    for one frame, as before this rule. The other order errs the safe way. Closing it needs a paint signal motion does
    not have.
  - **A hidden tab** runs no frames: targets jump until it shows. Nothing was painted, so that is the rule.
  - **Reduced motion switched off between a jump and a target**, with no frame between: the target glides from the
    jumped rect.
- **For a tiling renderer that took this rule's place.** Its switch-scoped fix goes. The rule now also covers the first
  mount, a container resize and a newly opened pane: each was a one-frame layout nobody meant to show. A renderer that
  puts a pane where another layer painted it (a drop's handover), or holds it under a divider, says so with `hold`.
- **Tests.** `test/layout-seen.test.ts`, with properties P1 to P11:
  - a target before a jump is seen is placed at once (seeded rects, every jump and target kind, both drawing modes);
  - after a frame it glides;
  - a target inside the next frame, or later in the jump's own frame, jumps;
  - batched, a jump written after a frame's batch, or only flushed, is not seen;
  - `hold`, `glideFrom` and a hold at the jumped rect glide;
  - a seeded random walk against an oracle of the rule;
  - one frame per burst, not a movement;
  - dispose, and removing, holding or gliding from the last jumped item, cancel it; reduced motion records nothing;
  - `idle()` does not wait for it;
  - two layout motions on one loop don't mark each other;
  - a reset of the loop's stats, before, inside or after the frame, changes nothing.

  `scripts/seen-mutants.mjs` runs nineteen mutants, each failing the assertion it names: seventeen of the layout
  motion, two of the loop's count of frames ended (`test/clock.test.ts`).

## Date

2026-12-01 (the release after 26.12.0).
