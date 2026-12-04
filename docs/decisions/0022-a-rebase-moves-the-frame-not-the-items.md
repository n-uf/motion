# 0022: A rebase moves the frame, not the items

*In progress: built on a branch, not yet on `live/motion`.*

A host measures its items' rects in a container's coordinates. When the container itself moves on screen in the same
commit as a layout change, every rect the layout motion holds is off by that move. `LayoutMotion.rebase(dx, dy)` says
so: the frame moved by (dx, dy) on screen, and nothing moved on screen.

## Context

A tiling renderer shows a tab strip above its panes while one is maximized: the container moves down 34 px in the
commit that maximizes. To keep each pane where it is on screen and glide on to its new place, the host must move the
motion's rects by the opposite of the container's move, and nothing else. No call did that:

- `hold` and `glideFrom` say "it is on screen here", so they mark the rect seen (decision 0018). For a pane jumped but
  not yet shown, the next target would glide from a rect no frame showed. `hold` also puts the item at rest, and
  `glideFrom` restarts the settle: both drop the velocity of a glide in flight.
- `jumpTo` says "be here, at rest": an item already on screen would snap on its next target.

What was weighed:

- **A third statement, not a variant of the two.** It makes no claim about what was shown, so it has no reason to touch
  seen-ness, velocity or the fade. A rect nobody saw is the same unseen rect, written from another corner.
- **On `LayoutMotion` only.** The statement is about a frame, and is only right when every item of the frame takes it
  together. A per-item call invites moving some items of a frame and not others, which shows as one item out of place.
  `except` reaches any subset that is not measured in that frame.
- **The name and the argument.** `shift(0, -34)` reads as "move the items up", the opposite of what it means, and makes
  every caller negate the move it holds. `rebase(dx, dy)` takes the frame's own move; motion subtracts it.
- **The same paint.** The host moves the frame in a commit; the corrected rects have to be drawn before that commit is
  painted, or one frame shows every item off by the move. An idle loop with no flush would never draw them.
- **The box.** A box that moves without changing size need not be laid out again, but its place still has to reach the
  drawable: the DOM drawable writes `left` and `top` in the offset parent, which is the frame that moved.
- **A host's own tasks.** Motion holds no rects of a `LayoutTask`; a host whose task keeps rects of the frame rebases
  them itself.
- **Measuring from a root that never moves** would avoid the call, but changes every path of a host that measures in
  its container (the drawn rects, the lift, the held item, the handover), where `rebase` is one call.

## Decision

> **A rebase changes no pixel.** Take any sequence of calls and frames (add, jump, target, hold, glide, show, in every
> item state). Run it once as it is. Run it again with rebases put in at any points, and every later rect given in the
> frame as moved. On screen the two runs are equal at every frame: the same drawn rects, the same fades, the same boxes
> at the same places, and the same targets taken as jumps.

- `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen here", and
  motion believes them; `rebase` says "the frame moved, and nothing moved on screen", and motion changes its numbers
  and nothing else.
- `rebase(dx, dy)` subtracts (dx, dy) from every item's drawn rect, target and box (a glide's start and goal with
  them). It keeps the velocity, the appearance (shown, showing, the fade) and seen-ness, in both directions: it never
  marks a rect seen, and never marks one unseen.
- Each moved box reaches its drawable through `layOut`: the same size at a new place. Unbatched, each item is drawn
  at once. Batched, the items are marked changed and the loop is asked for one write as a task, not a movement:
  `onActiveChange` is not called and `idle()` does not wait for it.
- `except` names items not measured in the frame that moved; they are untouched. Unknown ids are ignored.
- A number that is not finite reads as 0; (0, 0) does nothing at all. Reduced motion changes nothing.
- It is the caller's word. It comes first in a commit: every rect given after it is in the new frame. Never use it to
  move items.

## Consequences

- A host whose container moves in a commit keeps every item where it is on screen; the next targets glide from there,
  and a jumped rect no frame showed still never starts a glide.
- A rebase with no matching move of the frame moves every item on screen with no glide and counts it as seen; motion
  cannot check it.
- `Drawable.layOut` may now be called with a box of the same size at a new place; a drawable need only move the
  content.
- Checked by `packages/motion/test/layout-rebase.test.ts`: the property over generated sequences, batched and
  unbatched, with and without reduced motion, and its own rows (a zero rebase, numbers that are not finite, `except`,
  the batched write with an idle loop, `idle()` and `onActiveChange`). Its red controls are in
  `packages/motion/scripts/rebase-mutants.mjs`: a rebase that marks rects seen, marks them unseen, resets the velocity,
  leaves the target or the box behind, moves the box without laying it out, leaves the batched draw to a later frame,
  draws on a zero rebase, or ignores `except`.

## Date

2026-12-04 (the next release).
