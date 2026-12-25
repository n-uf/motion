/**
 * One item of a layout motion: what it draws, and how it settles, jumps, holds, fades and is rebased. It steps on no
 * loop of its own: the layout motion (./motion) steps it, says when to draw, and keeps which jumped rects have been seen.
 */
import type { Rect } from "../shapes";
import { translateSettle } from "../translate";
import { createSettle, popIn, reveal, type PopIn, type RevealFrame, type Settle } from "../values";

/**
 * What a {@link Drawable} draws on a frame: where the item is drawn, the box its content is laid out in, how to draw
 * the one at the other without stretching ({@link reveal}), and its appearance ({@link popIn}).
 */
export interface DrawFrame {
  /** Where the item is drawn this frame (its frame: background, border, shadow). */
  readonly drawn: Rect;
  /** The box its content is laid out in: where it is heading, or (held) where it was laid out last. */
  readonly box: Rect;
  /** How to draw `box`'s content at `drawn`: a move, the frame at the drawn size, the content clipped. */
  readonly reveal: RevealFrame;
  /** Its uniform appearance: scale about its center and opacity. */
  readonly pop: PopIn;
  /** How shown it is, 0 (gone) to 1. */
  readonly shown: number;
  /** All the way gone: hidden and at rest (out of sight and out of the way of the pointer). */
  readonly gone: boolean;
}

/**
 * How an item reaches the screen. The layout motion never measures or touches anything itself: it lays an item's
 * content out once per new box and draws it once per frame through this. {@link domDrawable} writes an element's
 * style; a canvas or a test can draw anything else.
 */
export interface Drawable {
  /**
   * Lay the content out in `box` (its position and size): called once per new box, never per frame. A box at a new
   * place with the same size moves the content; it need not lay it out again (`LayoutMotion.rebase` gives one).
   */
  layOut(box: Rect): void;
  /** Draw the item for this frame. */
  draw(frame: DrawFrame): void;
}

/**
 * One item the layout motion moves: give it a new place and it settles there from wherever it is drawn, once a frame
 * has shown it there.
 *
 * - {@link LayoutItem.moveTo}: a settle to the new place, retargeted from the drawn rect (no jump, no overshoot);
 *   the content is laid out at the new box at once and the item redrawn at once, so no frame shows the old offset
 *   from the new box.
 * - Seen: a rect placed by a jump (`LayoutMotion.add`, {@link LayoutItem.jumpTo}) is seen once a frame of the
 *   loop has ended after it reached the screen (drawn; batched, written). A new target before that is a jump too: no
 *   frame showed the rect a glide would start from, so the first frame shows the final place.
 * - Three statements: `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on
 *   screen here", and motion believes them; `LayoutMotion.rebase` says "the frame the rects are measured in
 *   moved, and nothing moved on screen", and motion changes its numbers and nothing else.
 * - A size change is revealed: the content is laid out at the target size and the frame clipped, never scaled.
 * - {@link LayoutItem.show}: appear or disappear with a uniform-scale fade.
 */
export interface LayoutItem {
  readonly id: string;
  /** Where it is drawn now. */
  readonly drawn: Rect;
  /** Where it is heading (its settle's target). */
  readonly target: Rect;
  /** The box its content is laid out in. */
  readonly box: Rect;
  /** At rest on its target. */
  readonly settled: boolean;
  /** How shown it is, 0 to 1, and whether it is heading for shown. */
  readonly shown: number;
  readonly showing: boolean;
  /** Its appearance is at rest (fully shown, or gone). */
  readonly shownSettled: boolean;
  /**
   * Settle to `to` from where it is drawn; lays the content out at `to` and redraws at once. While the drawn rect was
   * placed by a jump and is not seen yet, this is a jump to `to` instead.
   */
  moveTo(to: Rect): void;
  /**
   * Settle to `to` from where it is drawn, like {@link LayoutItem.moveTo}, but keep the content laid out in its box
   * while `to` is the box's size: for chasing a moving point (a pointer), which would otherwise lay the content out
   * again on every frame. A new size lays it out at `to`, as `moveTo` does. Optional, so an item from before it (or
   * a test double) still works where it is used: {@link holdItem} falls back to `moveTo`. `createLayoutMotion`'s
   * items always have it. Before a jumped rect is seen, a jump, as for `moveTo`.
   */
  retarget?(to: Rect): void;
  /**
   * Be at `to` now, at rest: no glide. `jumpTo` and `add` say "be here", and motion checks them; `hold` and
   * `glideFrom` say "it is on screen here", and motion believes them: `to` is seen once a frame has ended after it,
   * and a target given before that jumps too. `LayoutMotion.rebase` says "the frame moved, and nothing moved on
   * screen": an unseen `to` stays unseen.
   */
  jumpTo(to: Rect): void;
  /**
   * Drawn at `from` now, then settle to `to` (a FLIP's invert and play: `from` in the item's own coordinates). The way
   * to animate an entrance. `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it
   * is on screen here", and motion believes them: `from` counts as seen, and a new target glides on from the drawn
   * rect. `LayoutMotion.rebase` says "the frame moved, and nothing moved on screen": the glide goes on, moved
   * with the frame.
   */
  glideFrom(from: Rect, to: Rect): void;
  /**
   * Exactly at `r`, at rest (what a pointer holds); the content stays laid out in its box, moved with it. `jumpTo` and
   * `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen here", and motion believes
   * them: `r` counts as seen, and a drop right after it glides. Never hold a rect that was not on screen to get a glide.
   * `LayoutMotion.rebase` says "the frame moved, and nothing moved on screen": the held rect moves with the
   * frame, still at rest, and the next hold is given in the new frame.
   */
  hold(r: Rect): void;
  /** Appear (true) or disappear (false) with a uniform-scale fade; `now`: without the fade. */
  show(on: boolean, options?: { readonly now?: boolean }): void;
  /** Draw it again now (after its drawable's element was laid out anew from outside). */
  redraw(): void;
}

/** One item's frame in a batch (`LayoutMotionOptions.onDraw`). */
export interface DrawEntry {
  readonly id: string;
  readonly frame: DrawFrame;
}

/** What the layout motion gives its items. */
export interface ItemHost {
  /** The settle tempo now, per second. */
  readonly omega: () => number;
  readonly popFrom: number;
  readonly reduced: () => boolean;
  /** Make sure frames run: something moves. */
  readonly wake: () => void;
  /** Batched drawing: mark the item changed. Unbatched (null), an item draws as it changes. */
  readonly mark: ((id: string) => void) | null;
  /** Asks for a frame to draw a change made between frames in. */
  readonly changed: () => void;
  /** Its drawn rect was placed by a jump ("be here"). */
  readonly jumped: (id: string) => void;
  /** No frame has shown its jumped rect yet. */
  readonly isUnseen: (id: string) => boolean;
  /** The caller says its drawn rect is on screen. */
  readonly seen: (id: string) => void;
}

/** An item and the parts of it only the layout motion calls. */
export interface MovingItem {
  readonly item: LayoutItem;
  /** Lay it out and draw it for the first time. */
  place(): void;
  /** Draw it now, whatever the batch. */
  drawNow(): DrawEntry;
  /** One step of `dt` ms; true while it moves. */
  step(dt: number): boolean;
  /** Take the host's tempo. */
  retune(): void;
  /** The frame moved by (`dx`, `dy`): the same place on screen in the new frame's numbers. */
  rebase(dx: number, dy: number): void;
}

/** Two rects the same within a hundredth of a pixel. */
const same = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.width - b.width) < 0.01 && Math.abs(a.height - b.height) < 0.01;
const copy = (r: Rect): Rect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

export function createItem(host: ItemHost, id: string, drawable: Drawable, at: Rect, shown: boolean): MovingItem {
  const rect: Settle<Rect> = createSettle<Rect>(copy(at), { omega: host.omega() });
  // A number from 0 to 1: rest within a thousandth, not the default tenth (tuned for pixels).
  const pop: Settle<number> = createSettle(shown ? 1 : 0, { omega: host.omega(), restDelta: 0.001 });
  let box = copy(at);
  const drawNow = (): DrawEntry => {
    const drawn = rect.value;
    const frame: DrawFrame = { drawn, box, reveal: reveal(drawn, box), pop: popIn(pop.value, host.popFrom), shown: pop.value, gone: pop.settled && pop.value === 0 };
    drawable.draw(frame);
    return { id, frame };
  };
  // Batched: mark it changed (the batch draws it); a change between frames asks for a frame to draw it in.
  const draw = (): void => {
    if (!host.mark) {
      drawNow();
      return;
    }
    host.mark(id);
    host.changed();
  };
  const layOut = (to: Rect): void => {
    box = copy(to);
    drawable.layOut(box);
  };
  /** Head for `to`: a settle from the drawn rect, or (reduced motion) there at once. */
  const aim = (to: Rect): void => {
    if (host.reduced()) {
      rect.jumpTo(copy(to));
      draw();
      return;
    }
    rect.setTarget(copy(to));
    host.wake();
  };
  /** It moved on the last step (so the step that brings it to rest still draws it, batched). */
  let moved = false;
  const item: LayoutItem = {
    id,
    get drawn() {
      return rect.value;
    },
    get target() {
      return rect.target;
    },
    get box() {
      return box;
    },
    get settled() {
      return rect.settled;
    },
    get shown() {
      return pop.value;
    },
    get showing() {
      return pop.target === 1;
    },
    get shownSettled() {
      return pop.settled;
    },
    moveTo(to) {
      if (same(box, to) && same(rect.target, to)) return;
      // Placed by a jump and not seen yet: no frame showed where a glide would start, so this is a jump too.
      if (host.isUnseen(id)) {
        item.jumpTo(to);
        return;
      }
      layOut(to);
      // Laid out in the new box now: draw it at once at the drawn rect, else until the next frame it would show
      // the old offset from the new box (a dropped item would flash a frame away from where it was let go).
      draw();
      if (same(rect.target, to)) return;
      aim(to);
    },
    retarget(to) {
      if (to.width !== box.width || to.height !== box.height) {
        item.moveTo(to);
        return;
      }
      if (same(rect.target, to)) return;
      // Not seen yet: a jump, keeping the content laid out in its box as a retarget does.
      if (host.isUnseen(id)) {
        rect.jumpTo(copy(to));
        draw();
        host.jumped(id);
        return;
      }
      aim(to);
    },
    jumpTo(to) {
      layOut(to);
      rect.jumpTo(copy(to));
      draw();
      host.jumped(id);
    },
    glideFrom(from, to) {
      rect.jumpTo(copy(from));
      layOut(to);
      draw();
      aim(to);
      // The caller's word: `from` is on screen.
      host.seen(id);
    },
    hold(r) {
      rect.jumpTo(copy(r));
      draw();
      // The caller's word: `r` is on screen (where the pointer holds it), so a drop right after it glides.
      host.seen(id);
    },
    show(on, o = {}) {
      const want = on ? 1 : 0;
      if (o.now || host.reduced()) pop.jumpTo(want);
      else if (pop.target !== want) {
        pop.setTarget(want);
        host.wake();
      }
      draw();
    },
    redraw: draw,
  };
  return {
    item,
    place() {
      drawable.layOut(box);
      draw();
    },
    drawNow,
    step(dt) {
      const a = rect.step(dt);
      const b = pop.step(dt);
      // Batched, only an item that moved is drawn; else every item, every frame.
      if (!host.mark || a || b || moved) draw();
      moved = a || b;
      return a || b;
    },
    retune() {
      rect.configure({ omega: host.omega() });
      pop.configure({ omega: host.omega() });
    },
    // Velocity, the fade and seen-ness stay.
    rebase(dx, dy) {
      translateSettle(rect, { x: -dx, y: -dy, width: 0, height: 0 });
      box = { x: box.x - dx, y: box.y - dy, width: box.width, height: box.height };
      drawable.layOut(box);
      if (host.mark) host.mark(id);
      else drawNow();
    },
  };
}
