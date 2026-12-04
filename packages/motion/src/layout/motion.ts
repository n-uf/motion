import type { FrameInfo, FrameLoop, Phase } from "../clock/frame-loop";
import type { Rect } from "../shapes";
import { popIn, reveal, type PopIn, type RevealFrame } from "../values/reveal";
import { createSettle, SETTLE_TEMPO, translateSettle, type Settle } from "../values/settle";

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
   * place with the same size moves the content; it need not lay it out again ({@link LayoutMotion.rebase} gives one).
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
 * - Seen: a rect placed by a jump ({@link LayoutMotion.add}, {@link LayoutItem.jumpTo}) is seen once a frame of the
 *   loop has ended after it reached the screen (drawn; batched, written). A new target before that is a jump too: no
 *   frame showed the rect a glide would start from, so the first frame shows the final place.
 * - Three statements: `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on
 *   screen here", and motion believes them; {@link LayoutMotion.rebase} says "the frame the rects are measured in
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
   * and a target given before that jumps too. {@link LayoutMotion.rebase} says "the frame moved, and nothing moved on
   * screen": an unseen `to` stays unseen.
   */
  jumpTo(to: Rect): void;
  /**
   * Drawn at `from` now, then settle to `to` (a FLIP's invert and play: `from` in the item's own coordinates). The way
   * to animate an entrance. `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it
   * is on screen here", and motion believes them: `from` counts as seen, and a new target glides on from the drawn
   * rect. {@link LayoutMotion.rebase} says "the frame moved, and nothing moved on screen": the glide goes on, moved
   * with the frame.
   */
  glideFrom(from: Rect, to: Rect): void;
  /**
   * Exactly at `r`, at rest (what a pointer holds); the content stays laid out in its box, moved with it. `jumpTo` and
   * `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen here", and motion believes
   * them: `r` counts as seen, and a drop right after it glides. Never hold a rect that was not on screen to get a glide.
   * {@link LayoutMotion.rebase} says "the frame moved, and nothing moved on screen": the held rect moves with the
   * frame, still at rest, and the next hold is given in the new frame.
   */
  hold(r: Rect): void;
  /** Appear (true) or disappear (false) with a uniform-scale fade; `now`: without the fade. */
  show(on: boolean, options?: { readonly now?: boolean }): void;
  /** Draw it again now (after its drawable's element was laid out anew from outside). */
  redraw(): void;
}

/** A task the layout motion runs on every frame before it steps the items; true keeps the frames coming. */
export type LayoutTask = (frame: FrameInfo) => boolean | void;

/** One item's frame in a batch ({@link LayoutMotionOptions.onDraw}). */
export interface DrawEntry {
  readonly id: string;
  readonly frame: DrawFrame;
}

export interface LayoutMotionOptions {
  /** The frame loop every item steps on (one loop for all of them). */
  readonly loop: FrameLoop;
  /** The settle tempo, per second ({@link SETTLE_TEMPO}); default `SETTLE_TEMPO.default`. */
  readonly omega?: number;
  /** The frame phase the items step and draw in; default `"layout"`. */
  readonly phase?: Phase;
  /** Where an appearing item grows from, as a share of its size ({@link popIn}'s `from`); default 0.87. */
  readonly popFrom?: number;
  /**
   * Reduced motion: read on every new target and every show or hide. While true an item is placed on its new
   * target at once (no glide) and appears or disappears at once (no fade). A boolean, or the host's query (such as
   * the reduced-motion media query). Default false.
   */
  readonly reducedMotion?: boolean | (() => boolean);
  /**
   * Batched drawing: every item that changed is drawn in one pass per frame, after the items step: each one's
   * drawable, then this, once, with all of their frames. Changes made between frames (a new target, a hold) are
   * drawn on the next frame, or now by {@link LayoutMotion.flush}. Without it, each item is drawn as it changes.
   */
  readonly onDraw?: (batch: readonly DrawEntry[]) => void;
  /**
   * Called when frames start running (true) and when they stop (false: nothing moves any more), once per change, and
   * with false on `dispose` while they run. The one way to learn that the layout is idle; a test awaits
   * {@link LayoutMotion.idle} instead.
   */
  readonly onActiveChange?: (active: boolean) => void;
}

/**
 * Layout motion: items with an id and a target rect, each settled to its place on one shared frame loop.
 *
 * Give an item a new place ({@link LayoutItem.moveTo}) and it glides there from wherever it is drawn: the window
 * motion rules of `values/` (settle, reveal, popIn) applied to every item at once. The loop runs only while
 * something moves, or a task asks for frames, and stops by itself.
 *
 * A rect placed by a jump glides on only once it is seen: a frame of the loop has ended after it reached the screen
 * (see {@link LayoutItem}). An unbatched jump asks the loop for that one frame as a task, once per burst of jumps:
 * `loop.active` and the loop's queue count show it, as they show any scheduled task, but it is not a movement, so
 * `onActiveChange` is not called and {@link LayoutMotion.idle} does not wait for it. "Seen" is the clock's word: a
 * frame is the clock's statement that what was drawn before it ended is now presented (`ClockPort.requestFrame`).
 *
 * Three statements reach it: `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it
 * is on screen here", and motion believes them; {@link LayoutMotion.rebase} says "the frame the rects are measured in
 * moved, and nothing moved on screen", and motion changes its numbers and nothing else.
 *
 * It only animates the rects it is given: which items move where, and when, is the caller's layout.
 */
export interface LayoutMotion {
  /**
   * Add an item drawn by `drawable`, at `at`, shown (or gone: `{ shown: false }`). Its content is laid out at once.
   * `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen here", and
   * motion believes them: a target given before a frame has seen `at` is a jump. {@link LayoutMotion.rebase} says
   * "the frame moved, and nothing moved on screen", and changes no seen-ness. To animate an entrance, add it at its
   * place and {@link LayoutItem.glideFrom} where it comes from.
   */
  add(id: string, drawable: Drawable, at: Rect, options?: { readonly shown?: boolean }): LayoutItem;
  get(id: string): LayoutItem | undefined;
  /** Stop moving an item (its drawable is not touched again). */
  remove(id: string): void;
  /** Remove every item whose id is not in `ids` (the ones that left the layout). */
  retain(ids: Iterable<string>): void;
  /**
   * With {@link LayoutMotionOptions.onDraw}: draw the items changed since the last frame now, outside the loop. A
   * host calls it right after it commits a new layout, so the next paint shows every item where it is drawn, not a
   * frame at its new box. Without batching each item is already drawn as it changes, and it does nothing. It hands
   * the batch to the host but ends no frame: a jump flushed and then given a target still jumps.
   */
  flush(): void;
  /**
   * The frame the rects are measured in moved by (`dx`, `dy`) on screen, and nothing moved on screen: the third
   * statement, beside "be here" (`jumpTo`, `add`) and "it is on screen here" (`hold`, `glideFrom`). Motion subtracts
   * (`dx`, `dy`) from every item's drawn rect, target and box (a glide's start and goal with them) and changes nothing
   * else: each item keeps its velocity, its appearance (shown, showing, the fade) and whether a jumped rect has been
   * seen, in both directions. A host whose container moves on screen in a commit (a bar appears above the items)
   * calls it with the container's move, then gives its new targets as usual: every item stays where it is on screen
   * and glides on from there.
   *
   * It is the caller's word, like `hold`: motion cannot check that the frame moved. Never use it to move items: a
   * rebase with no matching move of the frame moves every item on screen with no glide, and still counts it as seen.
   * It comes first in a commit: every rect given after it is in the new frame. A host's own {@link LayoutTask} that
   * keeps rects of the frame rebases them itself; motion holds none of a task's state. Likewise, a host holding rects
   * through {@link holdItem} (the pointer's, a slot) gives them again in the new frame.
   *
   * Each moved box reaches its drawable through `layOut` (the same size at a new place), and each item is drawn in
   * the same paint: unbatched, at once; batched, the items are marked changed and the loop is asked for one write as a
   * task (as for the frame after an unbatched jump), not a movement: `onActiveChange` is not called and `idle()` does
   * not wait for it. A host may still `flush()` right after its commit. The same paint holds for a call from the
   * host's commit, not from inside `onDraw`.
   *
   * `except`: ids of items not measured in that frame (an item drawn in a layer of a frame that did not move); they
   * are left untouched. Unknown ids are ignored. A number that is not finite reads as 0, and (0, 0) does nothing at
   * all. Reduced motion changes nothing: a rebase is not a glide.
   */
  rebase(dx: number, dy: number, options?: { readonly except?: Iterable<string> }): void;
  readonly items: ReadonlyMap<string, LayoutItem>;
  /** Run `task` on every frame, before the items step; returns how to stop it. */
  task(task: LayoutTask): () => void;
  /** Call `listener` on every frame, after the items have stepped and been drawn; returns how to stop it. */
  onFrame(listener: (frame: FrameInfo) => void): () => void;
  /** Make sure at least one more frame runs (a task has something to do). */
  wake(): void;
  /** Set the tempo for every item (and the ones added later). */
  configure(config: { readonly omega?: number }): void;
  /**
   * Resolves once nothing moves (at once if nothing does): for a test. A host learns it from
   * {@link LayoutMotionOptions.onActiveChange}. Right after a jump it resolves at once, before the frame that sees the
   * jump: a target given then is still a jump. A test that means "drawn and seen" runs a frame (`clock.frame()`).
   */
  idle(): Promise<void>;
  /** Stop the frames and forget every item. */
  dispose(): void;
}

/** Two rects the same within a hundredth of a pixel. */
const same = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.width - b.width) < 0.01 && Math.abs(a.height - b.height) < 0.01;
const copy = (r: Rect): Rect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

/** Create the {@link LayoutMotion} for one surface. */
export function createLayoutMotion(options: LayoutMotionOptions): LayoutMotion {
  const { loop } = options;
  const phase = options.phase ?? "layout";
  const popFrom = options.popFrom ?? 0.87;
  let omega = options.omega ?? SETTLE_TEMPO.default;
  const items = new Map<string, LayoutItem>();
  const steps = new Map<string, (dt: number) => boolean>();
  const tasks = new Set<LayoutTask>();
  const frames = new Set<(frame: FrameInfo) => void>();
  const tempos = new Set<() => void>();
  /** What removing an item undoes besides its entry (its tempo hook). */
  const removers = new Map<string, () => void>();
  /** How to move each item's numbers when the frame moved ({@link LayoutMotion.rebase}). */
  const rebasers = new Map<string, (dx: number, dy: number) => void>();
  /** Cancels the write asked for to draw a batched rebase, while it is pending. */
  let rebasing: (() => void) | null = null;
  let waiters: (() => void)[] = [];
  let stop: (() => void) | null = null;
  let woken = false;
  let ticking = false;
  let active = false;
  const reduced = (): boolean => (typeof options.reducedMotion === "function" ? options.reducedMotion() : options.reducedMotion === true);
  const { onDraw, onActiveChange } = options;
  /** Batched drawing: how to draw each item, and the ones that changed since the last batch. */
  const drawers = new Map<string, () => DrawEntry>();
  const dirty = new Set<string>();
  /**
   * Items whose drawn rect was placed by a jump and is not seen yet: the count of the loop's ended frames when the
   * rect reached the screen (unbatched: drawn at the jump; batched: written by a batch), or null while no batch has
   * written it. The loop counts a frame only after all of its phases ran, so the rect is seen once that count has
   * grown, and a target later in the same frame, in any phase or order, still jumps. The count is `framesEnded`,
   * which `resetStats()` never touches.
   */
  const unseen = new Map<string, number | null>();
  /** Cancels the frame asked for to see the unbatched jumps, while it is pending. */
  let seeing: (() => void) | null = null;
  const ended = (): number => loop.framesEnded;
  /** The one function the frame to see jumps runs, so a burst of jumps queues one task. */
  const sawFrame = (): void => {
    seeing = null;
  };
  /** A rect placed by a jump ("be here"). Under reduced motion every target is a jump already: nothing to record. */
  const jumped = (id: string): void => {
    if (reduced()) return;
    unseen.set(id, onDraw ? null : ended());
    if (!onDraw && !seeing) seeing = loop.schedule("write", sawFrame);
  };
  const isUnseen = (id: string): boolean => {
    const at = unseen.get(id);
    if (at === undefined) return false;
    if (at === null || at === ended()) return true;
    unseen.delete(id);
    return false;
  };
  /**
   * The caller says it is on screen (`hold`, `glideFrom`), or it left. When no jump is left to see, the frame asked
   * for them is cancelled, so a loop shared with other work isn't kept busy by this one.
   */
  const seen = (id: string): void => {
    unseen.delete(id);
    if (!seeing) return;
    const now = ended();
    for (const [other, at] of unseen) if (at !== null && at !== now) unseen.delete(other);
    if (unseen.size === 0) {
      seeing();
      seeing = null;
    }
  };

  const setActive = (on: boolean): void => {
    if (on === active) return;
    active = on;
    onActiveChange?.(on);
  };

  const wake = (): void => {
    woken = true;
    if (stop) return;
    stop = loop.repeat(phase, tick);
    setActive(true);
  };

  /** Draw every item that changed, then hand the batch over once. */
  function writeBatch(): void {
    if (!onDraw || dirty.size === 0) return;
    const batch: DrawEntry[] = [];
    for (const id of dirty) {
      const entry = drawers.get(id)?.();
      if (entry) batch.push(entry);
      // A jumped rect reaches the screen when a batch writes it.
      if (unseen.get(id) === null) unseen.set(id, ended());
    }
    dirty.clear();
    if (batch.length > 0) onDraw(batch);
  }

  /** The one function the write asked for by a batched rebase runs, so a burst of rebases queues one task. */
  const wroteRebase = (): void => {
    rebasing = null;
    writeBatch();
  };

  function tick(frame: FrameInfo): boolean {
    let moving = woken;
    woken = false;
    ticking = true;
    for (const task of [...tasks]) if (task(frame)) moving = true;
    for (const step of [...steps.values()]) if (step(frame.delta)) moving = true;
    writeBatch();
    ticking = false;
    for (const listener of [...frames]) listener(frame);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a task or listener of this frame may wake the loop again (it sets `woken`), which the rule can't follow
    if (moving || woken) return true;
    stop = null;
    setActive(false);
    const resolve = waiters;
    waiters = [];
    for (const r of resolve) r();
    return false;
  }

  function add(id: string, drawable: Drawable, at: Rect, opts: { readonly shown?: boolean } = {}): LayoutItem {
    if (items.has(id)) throw new Error(`layout motion: item "${id}" is already added (remove it first)`);
    const rect: Settle<Rect> = createSettle<Rect>(copy(at), { omega });
    // A number from 0 to 1: rest within a thousandth, not the default tenth (tuned for pixels).
    const pop: Settle<number> = createSettle(opts.shown === false ? 0 : 1, { omega, restDelta: 0.001 });
    let box = copy(at);
    const frameOf = (): DrawFrame => {
      const drawn = rect.value;
      return { drawn, box, reveal: reveal(drawn, box), pop: popIn(pop.value, popFrom), shown: pop.value, gone: pop.settled && pop.value === 0 };
    };
    const drawNow = (): DrawEntry => {
      const frame = frameOf();
      drawable.draw(frame);
      return { id, frame };
    };
    // Batched: mark it changed (the batch draws it); a change between frames asks for a frame to draw it in.
    const draw = (): void => {
      if (!onDraw) {
        drawNow();
        return;
      }
      dirty.add(id);
      if (!ticking) wake();
    };
    const layOut = (to: Rect): void => {
      box = copy(to);
      drawable.layOut(box);
    };
    /** Head for `to`: a settle from the drawn rect, or (reduced motion) there at once. */
    const aim = (to: Rect): void => {
      if (reduced()) {
        rect.jumpTo(copy(to));
        draw();
        return;
      }
      rect.setTarget(copy(to));
      wake();
    };
    /** It moved on the last step (so the step that brings it to rest still draws it, batched). */
    let moved = false;
    const tempo = (): void => {
      rect.configure({ omega });
      pop.configure({ omega });
    };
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
        if (isUnseen(id)) {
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
        if (isUnseen(id)) {
          rect.jumpTo(copy(to));
          draw();
          jumped(id);
          return;
        }
        aim(to);
      },
      jumpTo(to) {
        layOut(to);
        rect.jumpTo(copy(to));
        draw();
        jumped(id);
      },
      glideFrom(from, to) {
        rect.jumpTo(copy(from));
        layOut(to);
        draw();
        aim(to);
        // The caller's word: `from` is on screen.
        seen(id);
      },
      hold(r) {
        rect.jumpTo(copy(r));
        draw();
        // The caller's word: `r` is on screen (where the pointer holds it), so a drop right after it glides.
        seen(id);
      },
      show(on, o = {}) {
        const want = on ? 1 : 0;
        if (o.now || reduced()) pop.jumpTo(want);
        else if (pop.target !== want) {
          pop.setTarget(want);
          wake();
        }
        draw();
      },
      redraw: draw,
    };
    drawers.set(id, drawNow);
    // The frame moved: the same place on screen in the new frame's numbers. Velocity, the fade and seen-ness stay.
    rebasers.set(id, (dx, dy) => {
      translateSettle(rect, { x: -dx, y: -dy, width: 0, height: 0 });
      box = { x: box.x - dx, y: box.y - dy, width: box.width, height: box.height };
      drawable.layOut(box);
      if (onDraw) dirty.add(id);
      else drawNow();
    });
    drawable.layOut(box);
    draw();
    items.set(id, item);
    // Placed at once: an add says "be here", like a jump.
    jumped(id);
    tempos.add(tempo);
    steps.set(id, (dt) => {
      const a = rect.step(dt);
      const b = pop.step(dt);
      // Batched, only an item that moved is drawn; else every item, every frame.
      if (!onDraw || a || b || moved) draw();
      moved = a || b;
      return a || b;
    });
    removers.set(id, () => {
      tempos.delete(tempo);
      drawers.delete(id);
      rebasers.delete(id);
      dirty.delete(id);
    });
    return item;
  }

  function remove(id: string): void {
    items.delete(id);
    steps.delete(id);
    removers.get(id)?.();
    removers.delete(id);
    seen(id);
  }

  return {
    add,
    get: (id) => items.get(id),
    remove,
    retain(ids) {
      const keep = new Set(ids);
      for (const id of [...items.keys()]) if (!keep.has(id)) remove(id);
    },
    flush: writeBatch,
    rebase(dx, dy, opts = {}) {
      const x = Number.isFinite(dx) ? dx : 0;
      const y = Number.isFinite(dy) ? dy : 0;
      if (x === 0 && y === 0) return;
      const except = new Set(opts.except ?? []);
      let moved = false;
      for (const [id, move] of rebasers) {
        if (except.has(id)) continue;
        move(x, y);
        moved = true;
      }
      // Batched: written in this paint. A frame's own tick writes them; else one write is asked for, a task and not a
      // movement (as the frame after an unbatched jump), so `idle()` and `onActiveChange` stay about movement.
      if (onDraw && moved && !ticking && !rebasing) rebasing = loop.schedule("write", wroteRebase);
    },
    items,
    task(task) {
      tasks.add(task);
      wake();
      return () => tasks.delete(task);
    },
    onFrame(listener) {
      frames.add(listener);
      return () => frames.delete(listener);
    },
    wake,
    configure(config) {
      if (config.omega !== undefined) omega = config.omega;
      for (const t of tempos) t();
    },
    idle: () => (stop ? new Promise<void>((r) => waiters.push(r)) : Promise.resolve()),
    dispose() {
      stop?.();
      stop = null;
      setActive(false);
      items.clear();
      steps.clear();
      drawers.clear();
      dirty.clear();
      tasks.clear();
      frames.clear();
      tempos.clear();
      removers.clear();
      rebasers.clear();
      unseen.clear();
      seeing?.();
      seeing = null;
      rebasing?.();
      rebasing = null;
      const resolve = waiters;
      waiters = [];
      for (const r of resolve) r();
    },
  };
}
